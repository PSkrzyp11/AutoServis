import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated

import structlog
from fastapi import Depends, Query, Request, WebSocket
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.dependencies import (
    OutboxDep,
    RedisDep,
    SessionDep,
    SettingsDep,
    StorageDep,
    TaskQueueDep,
)
from app.core.errors import ErrorCode, ForbiddenError, UnauthorizedError
from app.core.rate_limit import RateLimiter, RateLimitRule
from app.models.enums import UserRole
from app.models.user import User
from app.models.workshop import Workshop
from app.schemas.pagination import PageParams
from app.services.appointment_service import AppointmentService
from app.services.auth_service import AuthService
from app.services.billing_profile_service import BillingProfileService
from app.services.chat_service import ChatService
from app.services.dashboard_service import DashboardService
from app.services.estimate_service import EstimateService
from app.services.inventory_service import InventoryService
from app.services.invoice_service import InvoiceService
from app.services.notification_service import NotificationService
from app.services.order_service import OrderService
from app.services.password_reset_service import PasswordResetService
from app.services.realtime_service import RealtimeService
from app.services.service_book_service import ServiceBookService
from app.services.user_service import UserService
from app.services.vehicle_service import VehicleService
from app.services.workshop_resource_service import BayService, ServiceTypeService
from app.services.workshop_schedule_service import WorkshopScheduleService
from app.services.workshop_service import WorkshopPermission, WorkshopService
from app.ws.gateway import RealtimeGateway
from app.ws.manager import ConnectionManager
from app.ws.tickets import RealtimeTicketStore

DEFAULT_PAGE_LIMIT = 20
MAX_PAGE_LIMIT = 100
UNKNOWN_CLIENT_IDENTIFIER = "unknown"

LOGIN_RATE_LIMIT = RateLimitRule(scope="login", limit=10, window_seconds=60)
REGISTER_RATE_LIMIT = RateLimitRule(scope="register", limit=10, window_seconds=600)
PASSWORD_RESET_RATE_LIMIT = RateLimitRule(scope="password_reset", limit=5, window_seconds=900)

bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Access token returned by the login and refresh endpoints",
)


def get_auth_service(session: SessionDep, settings: SettingsDep) -> AuthService:
    return AuthService(session, settings)


def get_password_reset_service(
    session: SessionDep,
    settings: SettingsDep,
    task_queue: TaskQueueDep,
) -> PasswordResetService:
    return PasswordResetService(session, settings, task_queue)


def get_user_service(session: SessionDep) -> UserService:
    return UserService(session)


def get_workshop_service(session: SessionDep) -> WorkshopService:
    return WorkshopService(session)


def get_workshop_schedule_service(session: SessionDep) -> WorkshopScheduleService:
    return WorkshopScheduleService(session)


def get_bay_service(session: SessionDep) -> BayService:
    return BayService(session)


def get_service_type_service(session: SessionDep) -> ServiceTypeService:
    return ServiceTypeService(session)


def get_vehicle_service(session: SessionDep) -> VehicleService:
    return VehicleService(session)


def get_appointment_service(
    session: SessionDep,
    settings: SettingsDep,
    task_queue: TaskQueueDep,
    outbox: OutboxDep,
) -> AppointmentService:
    return AppointmentService(session, settings, task_queue, outbox)


def get_order_service(
    session: SessionDep, settings: SettingsDep, outbox: OutboxDep
) -> OrderService:
    return OrderService(session, settings, outbox)


def get_inventory_service(session: SessionDep, outbox: OutboxDep) -> InventoryService:
    return InventoryService(session, outbox)


def get_estimate_service(
    session: SessionDep,
    settings: SettingsDep,
    outbox: OutboxDep,
) -> EstimateService:
    return EstimateService(session, settings, outbox)


def get_chat_service(
    session: SessionDep,
    settings: SettingsDep,
    storage: StorageDep,
    outbox: OutboxDep,
) -> ChatService:
    return ChatService(session, settings, storage, outbox)


def get_invoice_service(
    session: SessionDep,
    settings: SettingsDep,
    storage: StorageDep,
    outbox: OutboxDep,
) -> InvoiceService:
    return InvoiceService(session, settings, storage, outbox)


def get_billing_profile_service(session: SessionDep) -> BillingProfileService:
    return BillingProfileService(session)


def get_service_book_service(session: SessionDep) -> ServiceBookService:
    return ServiceBookService(session)


def get_dashboard_service(session: SessionDep) -> DashboardService:
    return DashboardService(session)


def get_notification_service(session: SessionDep, outbox: OutboxDep) -> NotificationService:
    return NotificationService(session, outbox)


def get_realtime_service(
    session: SessionDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> RealtimeService:
    return RealtimeService(
        session, RealtimeTicketStore(redis, settings.realtime_ticket_ttl_seconds)
    )


def get_realtime_gateway(websocket: WebSocket, settings: SettingsDep) -> RealtimeGateway:
    manager: ConnectionManager = websocket.app.state.realtime_manager
    redis = websocket.app.state.redis
    return RealtimeGateway(
        manager,
        RealtimeTicketStore(redis, settings.realtime_ticket_ttl_seconds),
        settings.realtime_allowed_origins,
    )


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
PasswordResetServiceDep = Annotated[PasswordResetService, Depends(get_password_reset_service)]
UserServiceDep = Annotated[UserService, Depends(get_user_service)]
WorkshopServiceDep = Annotated[WorkshopService, Depends(get_workshop_service)]
WorkshopScheduleServiceDep = Annotated[
    WorkshopScheduleService,
    Depends(get_workshop_schedule_service),
]
BayServiceDep = Annotated[BayService, Depends(get_bay_service)]
ServiceTypeServiceDep = Annotated[ServiceTypeService, Depends(get_service_type_service)]
VehicleServiceDep = Annotated[VehicleService, Depends(get_vehicle_service)]
AppointmentServiceDep = Annotated[AppointmentService, Depends(get_appointment_service)]
OrderServiceDep = Annotated[OrderService, Depends(get_order_service)]
InventoryServiceDep = Annotated[InventoryService, Depends(get_inventory_service)]
EstimateServiceDep = Annotated[EstimateService, Depends(get_estimate_service)]
ChatServiceDep = Annotated[ChatService, Depends(get_chat_service)]
InvoiceServiceDep = Annotated[InvoiceService, Depends(get_invoice_service)]
ServiceBookServiceDep = Annotated[ServiceBookService, Depends(get_service_book_service)]
DashboardServiceDep = Annotated[DashboardService, Depends(get_dashboard_service)]
BillingProfileServiceDep = Annotated[BillingProfileService, Depends(get_billing_profile_service)]
NotificationServiceDep = Annotated[NotificationService, Depends(get_notification_service)]
RealtimeServiceDep = Annotated[RealtimeService, Depends(get_realtime_service)]
RealtimeGatewayDep = Annotated[RealtimeGateway, Depends(get_realtime_gateway)]


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    auth_service: AuthServiceDep,
) -> User:
    if credentials is None:
        raise UnauthorizedError(ErrorCode.UNAUTHORIZED, "Authentication required")
    user = await auth_service.get_user_from_access_token(credentials.credentials)
    structlog.contextvars.bind_contextvars(user_id=str(user.id))
    return user


CurrentUserDep = Annotated[User, Depends(get_current_user)]


def require_roles(*allowed_roles: UserRole) -> Callable[[User], Awaitable[User]]:
    async def ensure_role(user: CurrentUserDep) -> User:
        if user.role not in allowed_roles:
            raise ForbiddenError(ErrorCode.FORBIDDEN, "Insufficient permissions")
        return user

    return ensure_role


AdminUserDep = Annotated[User, Depends(require_roles(UserRole.ADMIN))]


def workshop_with_permission(
    permission: WorkshopPermission,
) -> Callable[[uuid.UUID, User, WorkshopService], Awaitable[Workshop]]:
    async def resolve_workshop(
        workshop_id: uuid.UUID,
        user: CurrentUserDep,
        workshop_service: WorkshopServiceDep,
    ) -> Workshop:
        return await workshop_service.get_accessible_workshop(user, workshop_id, permission)

    return resolve_workshop


StaffWorkshopDep = Annotated[
    Workshop,
    Depends(workshop_with_permission(WorkshopPermission.VIEW)),
]
ManagedWorkshopDep = Annotated[
    Workshop,
    Depends(workshop_with_permission(WorkshopPermission.MANAGE)),
]


def get_page_params(
    limit: Annotated[
        int,
        Query(ge=1, le=MAX_PAGE_LIMIT, description="Maximum number of items to return"),
    ] = DEFAULT_PAGE_LIMIT,
    offset: Annotated[int, Query(ge=0, description="Number of items to skip")] = 0,
) -> PageParams:
    return PageParams(limit=limit, offset=offset)


PageParamsDep = Annotated[PageParams, Depends(get_page_params)]


def rate_limited(rule: RateLimitRule) -> Callable[[Request, RedisDep], Awaitable[None]]:
    async def enforce_rate_limit(request: Request, redis: RedisDep) -> None:
        identifier = request.client.host if request.client else UNKNOWN_CLIENT_IDENTIFIER
        await RateLimiter(redis).hit(rule, identifier)

    return enforce_rate_limit
