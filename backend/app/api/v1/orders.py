import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.dependencies import (
    CurrentUserDep,
    EstimateServiceDep,
    InvoiceServiceDep,
    OrderServiceDep,
    PageParamsDep,
)
from app.api.v1.estimate_mappers import to_estimate_read
from app.api.v1.invoice_mappers import to_invoice_read
from app.api.v1.order_mappers import to_client_detail, to_client_read
from app.models.enums import EstimateDecision
from app.schemas.errors import error_responses
from app.schemas.estimate import EstimateRead, EstimateRejection
from app.schemas.invoice import InvoicePdfLink, InvoiceRead
from app.schemas.order import ClientOrderDetail, ClientOrderRead, OrderScope
from app.schemas.pagination import Page

router = APIRouter(prefix="/orders", tags=["orders"])

AUTH_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)


@router.get(
    "/mine",
    summary="List my service orders",
    description="Orders opened for vehicles of the signed in client, newest first.",
    responses=error_responses(*AUTH_ERRORS),
)
async def list_my_orders(
    user: CurrentUserDep,
    order_service: OrderServiceDep,
    page: PageParamsDep,
    scope: Annotated[OrderScope, Query(description="Open or closed orders")] = OrderScope.ACTIVE,
) -> Page[ClientOrderRead]:
    orders, total = await order_service.list_for_client(user, scope, page)
    return Page[ClientOrderRead](
        items=[to_client_read(order) for order in orders],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@router.get(
    "/{order_id}",
    summary="Get my service order",
    description="Includes the diagnosis and the status history without internal notes.",
    responses=error_responses(*AUTH_ERRORS, status.HTTP_404_NOT_FOUND),
)
async def get_my_order(
    order_id: uuid.UUID,
    user: CurrentUserDep,
    order_service: OrderServiceDep,
) -> ClientOrderDetail:
    return to_client_detail(await order_service.get_for_client(user, order_id))


@router.get(
    "/{order_id}/estimates",
    summary="List estimates of my order",
    description="Sent and decided estimates, newest first. Drafts stay hidden.",
    responses=error_responses(*AUTH_ERRORS, status.HTTP_404_NOT_FOUND),
)
async def list_my_estimates(
    order_id: uuid.UUID,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> list[EstimateRead]:
    estimates = await estimate_service.list_for_client(user, order_id)
    return [to_estimate_read(estimate) for estimate in estimates]


@router.post(
    "/{order_id}/estimates/{estimate_id}/accept",
    summary="Accept the estimate",
    description="Parts are taken from stock and the workshop starts the repair.",
    responses=error_responses(*AUTH_ERRORS, status.HTTP_404_NOT_FOUND, status.HTTP_409_CONFLICT),
)
async def accept_estimate(
    order_id: uuid.UUID,
    estimate_id: uuid.UUID,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> EstimateRead:
    estimate = await estimate_service.decide_by_client(
        user,
        order_id,
        estimate_id,
        EstimateDecision.ACCEPT,
    )
    return to_estimate_read(estimate)


@router.post(
    "/{order_id}/estimates/{estimate_id}/reject",
    summary="Reject the estimate",
    description="The order goes back to diagnosis and the workshop prepares a new version.",
    responses=error_responses(*AUTH_ERRORS, status.HTTP_404_NOT_FOUND, status.HTTP_409_CONFLICT),
)
async def reject_estimate(
    order_id: uuid.UUID,
    estimate_id: uuid.UUID,
    payload: EstimateRejection,
    user: CurrentUserDep,
    estimate_service: EstimateServiceDep,
) -> EstimateRead:
    estimate = await estimate_service.decide_by_client(
        user,
        order_id,
        estimate_id,
        EstimateDecision.REJECT,
        payload.reason,
    )
    return to_estimate_read(estimate)


@router.get(
    "/{order_id}/invoice",
    summary="Get the invoice of my order",
    responses=error_responses(*AUTH_ERRORS, status.HTTP_404_NOT_FOUND),
)
async def get_my_invoice(
    order_id: uuid.UUID,
    user: CurrentUserDep,
    invoice_service: InvoiceServiceDep,
) -> InvoiceRead:
    invoice = await invoice_service.get_for_client(user, order_id)
    return to_invoice_read(invoice)


@router.get(
    "/{order_id}/invoice/pdf",
    summary="Get a link to the PDF of my invoice",
    description="Returns a short lived download link or INVOICE_PDF_NOT_READY while generating.",
    responses=error_responses(*AUTH_ERRORS, status.HTTP_404_NOT_FOUND, status.HTTP_409_CONFLICT),
)
async def get_my_invoice_pdf(
    order_id: uuid.UUID,
    user: CurrentUserDep,
    invoice_service: InvoiceServiceDep,
) -> InvoicePdfLink:
    invoice = await invoice_service.get_for_client(user, order_id)
    return await invoice_service.pdf_link(invoice)
