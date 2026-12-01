from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.dependencies import DashboardServiceDep, ManagedWorkshopDep
from app.schemas.dashboard import WorkshopDashboard
from app.schemas.errors import error_responses

router = APIRouter(prefix="/workshops/{workshop_id}", tags=["dashboard"])

MANAGER_ERRORS = (
    status.HTTP_401_UNAUTHORIZED,
    status.HTTP_403_FORBIDDEN,
    status.HTTP_404_NOT_FOUND,
    status.HTTP_422_UNPROCESSABLE_CONTENT,
)


@router.get(
    "/dashboard",
    summary="Get key figures of a workshop for a period",
    description=(
        "Revenue, orders, repair times, estimate acceptance and no-shows for the period and the "
        "period of the same length right before it, plus a snapshot of the workshop right now. "
        "Dates are local to the workshop; the default period is the last 30 days and the longest "
        "is 366 days."
    ),
    responses=error_responses(*MANAGER_ERRORS),
)
async def get_dashboard(
    workshop: ManagedWorkshopDep,
    dashboard_service: DashboardServiceDep,
    from_date: Annotated[date | None, Query(description="First local date")] = None,
    to_date: Annotated[date | None, Query(description="Last local date, today by default")] = None,
) -> WorkshopDashboard:
    return await dashboard_service.get(workshop, from_date, to_date)
