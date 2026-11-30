import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.dependencies import ChatServiceDep, CurrentUserDep
from app.schemas.chat import (
    DEFAULT_CHAT_PAGE_SIZE,
    MAX_CHAT_PAGE_SIZE,
    AttachmentUploadRead,
    AttachmentUploadRequest,
    ChatPage,
    MessageCreate,
    MessageRead,
)
from app.schemas.errors import error_responses

router = APIRouter(prefix="/orders/{order_id}/chat", tags=["chat"])

CLIENT_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_404_NOT_FOUND)
BeforeQuery = Annotated[
    uuid.UUID | None,
    Query(description="Return messages older than this message"),
]
LimitQuery = Annotated[int, Query(ge=1, le=MAX_CHAT_PAGE_SIZE)]


@router.get(
    "",
    summary="Read the chat of my order",
    description="Messages with the workshop from the oldest to the newest, paged backwards.",
    responses=error_responses(*CLIENT_ERRORS),
)
async def list_messages(
    order_id: uuid.UUID,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
    before: BeforeQuery = None,
    limit: LimitQuery = DEFAULT_CHAT_PAGE_SIZE,
) -> ChatPage:
    return await chat_service.list_for_client(user, order_id, before=before, limit=limit)


@router.post(
    "/messages",
    status_code=status.HTTP_201_CREATED,
    summary="Write to the workshop",
    description="Sends text and photos uploaded before with the attachment upload endpoint.",
    responses=error_responses(*CLIENT_ERRORS, status.HTTP_409_CONFLICT),
)
async def send_message(
    order_id: uuid.UUID,
    payload: MessageCreate,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
) -> MessageRead:
    return await chat_service.send_for_client(user, order_id, payload)


@router.post(
    "/attachments",
    status_code=status.HTTP_201_CREATED,
    summary="Prepare a photo upload",
    description=(
        "Returns a short lived form for uploading the photo straight to storage. "
        "Photos are checked, stripped of metadata and resized after the message is sent."
    ),
    responses=error_responses(
        *CLIENT_ERRORS,
        status.HTTP_409_CONFLICT,
        status.HTTP_413_CONTENT_TOO_LARGE,
    ),
)
async def request_upload(
    order_id: uuid.UUID,
    payload: AttachmentUploadRequest,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
) -> AttachmentUploadRead:
    return await chat_service.request_upload_for_client(user, order_id, payload)


@router.post(
    "/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark the chat as read",
    description="Also marks new message notifications of this order as read.",
    responses=error_responses(*CLIENT_ERRORS),
)
async def mark_read(
    order_id: uuid.UUID,
    user: CurrentUserDep,
    chat_service: ChatServiceDep,
) -> None:
    await chat_service.mark_read_for_client(user, order_id)
