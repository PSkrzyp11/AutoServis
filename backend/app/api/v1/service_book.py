import uuid

from fastapi import APIRouter, Response, status

from app.api.dependencies import CurrentUserDep, ServiceBookServiceDep, StaffWorkshopDep
from app.schemas.errors import error_responses
from app.schemas.service_book import (
    OwnEntryRecord,
    RemindersUpdate,
    ServiceBookRead,
    ServiceEntryCreate,
    StaffVehicleHistory,
)

router = APIRouter(tags=["service-book"])

CLIENT_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_404_NOT_FOUND)
STAFF_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)
PDF_MEDIA_TYPE = "application/pdf"


@router.get(
    "/vehicles/{vehicle_id}/service-book",
    summary="Get the service book of my vehicle",
    description=(
        "Completed workshop orders and own entries, newest first, with the maintenance plan "
        "computed from them."
    ),
    responses=error_responses(*CLIENT_ERRORS),
)
async def get_service_book(
    vehicle_id: uuid.UUID,
    user: CurrentUserDep,
    service_book: ServiceBookServiceDep,
) -> ServiceBookRead:
    return await service_book.get(user, vehicle_id)


@router.post(
    "/vehicles/{vehicle_id}/service-book/entries",
    status_code=status.HTTP_201_CREATED,
    summary="Add a service done elsewhere",
    responses=error_responses(*CLIENT_ERRORS),
)
async def add_service_entry(
    vehicle_id: uuid.UUID,
    payload: ServiceEntryCreate,
    user: CurrentUserDep,
    service_book: ServiceBookServiceDep,
) -> OwnEntryRecord:
    entry = await service_book.add_entry(user, vehicle_id, payload)
    return OwnEntryRecord.model_validate(entry)


@router.delete(
    "/vehicles/{vehicle_id}/service-book/entries/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an own service entry",
    responses=error_responses(*CLIENT_ERRORS),
)
async def delete_service_entry(
    vehicle_id: uuid.UUID,
    entry_id: uuid.UUID,
    user: CurrentUserDep,
    service_book: ServiceBookServiceDep,
) -> None:
    await service_book.delete_entry(user, vehicle_id, entry_id)


@router.put(
    "/vehicles/{vehicle_id}/service-book/reminders",
    summary="Turn maintenance reminders on or off for my vehicle",
    responses=error_responses(*CLIENT_ERRORS),
)
async def set_reminders(
    vehicle_id: uuid.UUID,
    payload: RemindersUpdate,
    user: CurrentUserDep,
    service_book: ServiceBookServiceDep,
) -> ServiceBookRead:
    return await service_book.set_reminders(user, vehicle_id, payload.enabled)


@router.get(
    "/vehicles/{vehicle_id}/service-book/pdf",
    summary="Download the service book as PDF",
    response_class=Response,
    responses={
        status.HTTP_200_OK: {"content": {PDF_MEDIA_TYPE: {}}, "description": "PDF document"},
        **error_responses(*CLIENT_ERRORS),
    },
)
async def download_service_book(
    vehicle_id: uuid.UUID,
    user: CurrentUserDep,
    service_book: ServiceBookServiceDep,
) -> Response:
    document = await service_book.document(user, vehicle_id)
    return Response(
        content=document.content,
        media_type=PDF_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{document.file_name}"'},
    )


@router.get(
    "/workshops/{workshop_id}/orders/{order_id}/vehicle-history",
    summary="Get earlier visits of the order's vehicle in this workshop",
    description=(
        "Only orders completed in this workshop are listed; own entries of the owner stay private."
    ),
    responses=error_responses(*STAFF_ERRORS),
)
async def get_vehicle_history(
    order_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    service_book: ServiceBookServiceDep,
) -> StaffVehicleHistory:
    return await service_book.staff_history(workshop, order_id)
