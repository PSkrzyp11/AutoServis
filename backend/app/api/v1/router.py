from fastapi import APIRouter

from app.api.v1 import (
    admin_users,
    admin_workshops,
    appointments,
    auth,
    notifications,
    order_chat,
    orders,
    realtime,
    service_book,
    users,
    vehicles,
    workshop_appointments,
    workshop_dashboard,
    workshop_estimates,
    workshop_invoices,
    workshop_order_chat,
    workshop_orders,
    workshop_parts,
    workshop_resources,
    workshops,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(workshops.router)
api_router.include_router(workshop_resources.router)
api_router.include_router(workshop_appointments.router)
api_router.include_router(appointments.router)
api_router.include_router(workshop_orders.router)
api_router.include_router(workshop_estimates.router)
api_router.include_router(workshop_parts.router)
api_router.include_router(workshop_invoices.router)
api_router.include_router(workshop_order_chat.router)
api_router.include_router(orders.router)
api_router.include_router(order_chat.router)
api_router.include_router(notifications.router)
api_router.include_router(realtime.router)
api_router.include_router(vehicles.router)
api_router.include_router(service_book.router)
api_router.include_router(workshop_dashboard.router)
api_router.include_router(admin_users.router)
api_router.include_router(admin_workshops.router)
