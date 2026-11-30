from app.models.estimate import Estimate
from app.schemas.estimate import (
    EstimateItemRead,
    EstimateRead,
    EstimateSummary,
    StaffEstimateItemRead,
    StaffEstimateRead,
)
from app.schemas.order import OrderPerson


def to_estimate_read(estimate: Estimate) -> EstimateRead:
    return EstimateRead.model_validate(estimate)


def to_staff_estimate_read(estimate: Estimate) -> StaffEstimateRead:
    base = EstimateSummary.model_validate(estimate).model_dump()
    return StaffEstimateRead(
        **base,
        items=[
            StaffEstimateItemRead(
                **EstimateItemRead.model_validate(item).model_dump(),
                stock_quantity=item.part.quantity if item.part else None,
            )
            for item in estimate.items
        ],
        created_by=OrderPerson.model_validate(estimate.created_by) if estimate.created_by else None,
        decided_by=OrderPerson.model_validate(estimate.decided_by) if estimate.decided_by else None,
    )
