from fastapi import APIRouter, status

from app.api.dependencies import (
    BillingProfileServiceDep,
    CurrentUserDep,
    UserServiceDep,
    WorkshopServiceDep,
)
from app.schemas.errors import error_responses
from app.schemas.invoice import BillingProfileRead, BillingProfileUpdate
from app.schemas.user import UserProfileUpdate, UserRead
from app.schemas.workshop import WorkshopSummary

router = APIRouter(prefix="/users", tags=["users"])


@router.get(
    "/me",
    summary="Get the current user",
    responses=error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
)
async def get_me(user: CurrentUserDep) -> UserRead:
    return UserRead.model_validate(user)


@router.patch(
    "/me",
    summary="Update the current user's profile",
    responses=error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
)
async def update_me(
    payload: UserProfileUpdate,
    user: CurrentUserDep,
    user_service: UserServiceDep,
) -> UserRead:
    updated_user = await user_service.update_profile(user, payload)
    return UserRead.model_validate(updated_user)


@router.get(
    "/me/workshops",
    summary="List workshops I work in",
    description="Returns the workshops a mechanic or manager is assigned to.",
    responses=error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
)
async def list_my_workshops(
    user: CurrentUserDep,
    workshop_service: WorkshopServiceDep,
) -> list[WorkshopSummary]:
    workshops = await workshop_service.list_for_member(user)
    return [WorkshopSummary.model_validate(workshop) for workshop in workshops]


@router.get(
    "/me/billing-profile",
    summary="Get my billing details",
    description="Details printed on invoices. Returns 404 when they were never saved.",
    responses=error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_404_NOT_FOUND),
)
async def get_billing_profile(
    user: CurrentUserDep,
    billing_service: BillingProfileServiceDep,
) -> BillingProfileRead:
    return BillingProfileRead.model_validate(await billing_service.get(user))


@router.put(
    "/me/billing-profile",
    summary="Save my billing details",
    description="Used for invoices issued from now on. Company name and NIP are optional.",
    responses=error_responses(status.HTTP_401_UNAUTHORIZED),
)
async def save_billing_profile(
    payload: BillingProfileUpdate,
    user: CurrentUserDep,
    billing_service: BillingProfileServiceDep,
) -> BillingProfileRead:
    return BillingProfileRead.model_validate(await billing_service.save(user, payload))


@router.delete(
    "/me/billing-profile",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove my billing details",
    responses=error_responses(status.HTTP_401_UNAUTHORIZED, status.HTTP_404_NOT_FOUND),
)
async def delete_billing_profile(
    user: CurrentUserDep,
    billing_service: BillingProfileServiceDep,
) -> None:
    await billing_service.delete(user)
