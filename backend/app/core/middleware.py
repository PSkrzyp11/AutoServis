import re
import time
import uuid

import structlog
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging import get_logger

REQUEST_ID_HEADER = "X-Request-ID"
VALID_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]{1,64}$")
MILLISECONDS_IN_SECOND = 1000

logger = get_logger()


def resolve_request_id(headers: Headers) -> str:
    incoming_request_id = headers.get(REQUEST_ID_HEADER, "")
    if VALID_REQUEST_ID_PATTERN.fullmatch(incoming_request_id):
        return incoming_request_id
    return uuid.uuid4().hex


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        request_id = resolve_request_id(Headers(scope=scope))
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(request_id=request_id)
        started_at = time.perf_counter()

        async def send_with_request_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
                logger.info(
                    "request_completed",
                    method=scope["method"],
                    path=scope["path"],
                    status_code=message["status"],
                    duration_ms=round(
                        (time.perf_counter() - started_at) * MILLISECONDS_IN_SECOND, 2
                    ),
                )
            await send(message)

        await self._app(scope, receive, send_with_request_id)
