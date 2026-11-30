import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.dependencies import (
    CurrentUserDep,
    InventoryServiceDep,
    ManagedWorkshopDep,
    PageParamsDep,
    StaffWorkshopDep,
)
from app.repositories.inventory_repository import PartFilters, PartSorting
from app.schemas.errors import error_responses
from app.schemas.inventory import (
    PartCreate,
    PartRead,
    PartSortField,
    PartUpdate,
    StockMovementCreate,
    StockMovementRead,
)
from app.schemas.pagination import Page, SortOrder

SEARCH_MAX_LENGTH = 100

router = APIRouter(prefix="/workshops/{workshop_id}/parts", tags=["inventory"])

STAFF_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


@router.get(
    "",
    summary="List parts in stock",
    description="Searches by name or SKU. Staff of the workshop can read the inventory.",
    responses=error_responses(*STAFF_ERRORS),
)
async def list_parts(
    *,
    workshop: StaffWorkshopDep,
    inventory_service: InventoryServiceDep,
    page: PageParamsDep,
    search: Annotated[
        str | None,
        Query(max_length=SEARCH_MAX_LENGTH, description="Case-insensitive name or SKU match"),
    ] = None,
    below_minimum: Annotated[
        bool,
        Query(description="Only parts with stock below the minimum level"),
    ] = False,
    include_inactive: Annotated[bool, Query(description="Include deactivated parts")] = False,
    sort_by: Annotated[PartSortField, Query(description="Field used for sorting")] = (
        PartSortField.NAME
    ),
    sort_order: Annotated[SortOrder, Query(description="Sorting direction")] = SortOrder.ASC,
) -> Page[PartRead]:
    parts, total = await inventory_service.search(
        workshop,
        PartFilters(search=search, below_minimum=below_minimum, include_inactive=include_inactive),
        PartSorting(field=sort_by, order=sort_order),
        page,
    )
    return Page[PartRead](
        items=[PartRead.model_validate(part) for part in parts],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    summary="Add a part",
    description="Available to managers. An initial quantity is recorded as a delivery.",
    responses=error_responses(*STAFF_ERRORS, status.HTTP_409_CONFLICT),
)
async def create_part(
    payload: PartCreate,
    workshop: ManagedWorkshopDep,
    user: CurrentUserDep,
    inventory_service: InventoryServiceDep,
) -> PartRead:
    return PartRead.model_validate(await inventory_service.create(workshop, user, payload))


@router.get("/{part_id}", summary="Get a part", responses=error_responses(*STAFF_ERRORS))
async def get_part(
    part_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    inventory_service: InventoryServiceDep,
) -> PartRead:
    return PartRead.model_validate(await inventory_service.get(workshop, part_id))


@router.patch(
    "/{part_id}",
    summary="Update a part",
    description="Stock levels change only through movements.",
    responses=error_responses(*STAFF_ERRORS, status.HTTP_409_CONFLICT),
)
async def update_part(
    part_id: uuid.UUID,
    payload: PartUpdate,
    workshop: ManagedWorkshopDep,
    inventory_service: InventoryServiceDep,
) -> PartRead:
    return PartRead.model_validate(await inventory_service.update(workshop, part_id, payload))


@router.get(
    "/{part_id}/movements",
    summary="List stock movements of a part",
    description="Newest first.",
    responses=error_responses(*STAFF_ERRORS),
)
async def list_movements(
    part_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    inventory_service: InventoryServiceDep,
    page: PageParamsDep,
) -> Page[StockMovementRead]:
    movements, total = await inventory_service.list_movements(workshop, part_id, page)
    return Page[StockMovementRead](
        items=[StockMovementRead.model_validate(movement) for movement in movements],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@router.post(
    "/{part_id}/movements",
    status_code=status.HTTP_201_CREATED,
    summary="Record a delivery or a correction",
    description=(
        "Available to managers. Managers are notified when the stock falls below the minimum."
    ),
    responses=error_responses(*STAFF_ERRORS),
)
async def record_movement(
    part_id: uuid.UUID,
    payload: StockMovementCreate,
    workshop: ManagedWorkshopDep,
    user: CurrentUserDep,
    inventory_service: InventoryServiceDep,
) -> PartRead:
    part = await inventory_service.record_movement(workshop, user, part_id, payload)
    return PartRead.model_validate(part)
