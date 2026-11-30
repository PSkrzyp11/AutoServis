import uuid

from fastapi import APIRouter, status

from app.api.dependencies import ChatServiceDep, CurrentUserDep, StaffWorkshopDep
from app.api.v1.order_chat import BeforeQuery, LimitQuery
from app.schemas.chat import (
    DEFAULT_CHAT_PAGE_SIZE,
    AttachmentUploadRead,
    AttachmentUploadRequest,
    ChatPage,
    MessageCreate,
    MessageRead,
)
from app.schemas.errors import error_responses

router = APIRouter(prefix="/workshops/{workshop_id}/orders/{order_id}/chat", tags=["chat"])

STAFF_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


@router.get(
    "",
    summary="Read the chat of an order",
    description="Messages with the client from the oldest to the newest, paged backwards.",
    responses=error_responses(*STAFF_ERRORS),
)
async def list_messages(
    *,
    order_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
    before: BeforeQuery = None,
    limit: LimitQuery = DEFAULT_CHAT_PAGE_SIZE,
) -> ChatPage:
    return await chat_service.list_for_staff(
        workshop,
        user,
        order_id,
        before=before,
        limit=limit,
    )


@router.post(
    "/messages",
    status_code=status.HTTP_201_CREATED,
    summary="Write to the client",
    description="Any member of the workshop can write while the order is open.",
    responses=error_responses(*STAFF_ERRORS, status.HTTP_409_CONFLICT),
)
async def send_message(
    order_id: uuid.UUID,
    payload: MessageCreate,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
) -> MessageRead:
    return await chat_service.send_for_staff(workshop, user, order_id, payload)


@router.post(
    "/attachments",
    status_code=status.HTTP_201_CREATED,
    summary="Prepare a photo upload",
    description="Returns a short lived form for uploading the photo straight to storage.",
    responses=error_responses(
        *STAFF_ERRORS,
        status.HTTP_409_CONFLICT,
        status.HTTP_413_CONTENT_TOO_LARGE,
    ),
)
async def request_upload(
    order_id: uuid.UUID,
    payload: AttachmentUploadRequest,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
) -> AttachmentUploadRead:
    return await chat_service.request_upload_for_staff(workshop, user, order_id, payload)


@router.post(
    "/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark the chat as read",
    description="Also marks new message notifications of this order as read.",
    responses=error_responses(*STAFF_ERRORS),
)
async def mark_read(
    order_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
) -> None:
    await chat_service.mark_read_for_staff(workshop, user, order_id)
