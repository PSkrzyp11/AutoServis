import uuid

from fastapi import APIRouter, status

from app.api.dependencies import (
    CurrentUserDep,
    EstimateServiceDep,
    ManagedWorkshopDep,
    StaffWorkshopDep,
)
from app.api.v1.estimate_mappers import to_staff_estimate_read
from app.schemas.errors import error_responses
from app.schemas.estimate import EstimateDecisionOnBehalf, EstimateItemsUpdate, StaffEstimateRead

router = APIRouter(
    prefix="/workshops/{workshop_id}/orders/{order_id}/estimates",
    tags=["estimates"],
)

STAFF_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)
CHANGE_ERRORS = error_responses(*STAFF_ERRORS, status.HTTP_409_CONFLICT)


@router.get(
    "",
    summary="List estimates of an order",
    description="All versions including drafts, newest first, with the current stock of parts.",
    responses=error_responses(*STAFF_ERRORS),
)
async def list_estimates(
    order_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    estimate_service: EstimateServiceDep,
) -> list[StaffEstimateRead]:
    estimates = await estimate_service.list_for_staff(workshop, order_id)
    return [to_staff_estimate_read(estimate) for estimate in estimates]


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    summary="Start a new estimate",
    description=(
        "Creates a draft for an order that was received or is being diagnosed. Items of the last "
        "rejected version are copied."
    ),
    responses=CHANGE_ERRORS,
)
async def create_estimate(
    order_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> StaffEstimateRead:
    estimate = await estimate_service.create_draft(workshop, user, order_id)
    return to_staff_estimate_read(estimate)


@router.put(
    "/{estimate_id}/items",
    summary="Replace the items of a draft estimate",
    description=(
        "Part prices default to the inventory price, labor to the workshop rate. "
        "Totals are calculated by the server."
    ),
    responses=CHANGE_ERRORS,
)
async def replace_estimate_items(
    *,
    order_id: uuid.UUID,
    estimate_id: uuid.UUID,
    payload: EstimateItemsUpdate,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> StaffEstimateRead:
    estimate = await estimate_service.replace_items(
        workshop,
        user,
        order_id,
        estimate_id,
        payload.items,
    )
    return to_staff_estimate_read(estimate)


@router.post(
    "/{estimate_id}/send",
    summary="Send the estimate to the client",
    description=(
        "Requires a diagnosis and at least one item. The order moves to WAITING_FOR_APPROVAL "
        "and the client is notified."
    ),
    responses=CHANGE_ERRORS,
)
async def send_estimate(
    order_id: uuid.UUID,
    estimate_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> StaffEstimateRead:
    estimate = await estimate_service.send(workshop, user, order_id, estimate_id)
    return to_staff_estimate_read(estimate)


@router.post(
    "/{estimate_id}/decision",
    summary="Record the client decision on their behalf",
    description="Available to managers, for example after a phone call. The note is required.",
    responses=CHANGE_ERRORS,
)
async def decide_on_behalf(
    *,
    order_id: uuid.UUID,
    estimate_id: uuid.UUID,
    payload: EstimateDecisionOnBehalf,
    workshop: ManagedWorkshopDep,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> StaffEstimateRead:
    estimate = await estimate_service.decide_on_behalf(
        workshop,
        user,
        order_id,
        estimate_id,
        payload,
    )
    return to_staff_estimate_read(estimate)
