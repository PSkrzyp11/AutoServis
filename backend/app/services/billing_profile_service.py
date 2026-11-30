from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.invoice import BillingProfile
from app.models.user import User
from app.repositories.invoice_repository import InvoiceRepository
from app.schemas.invoice import BillingProfileUpdate


class BillingProfileService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._invoices = InvoiceRepository(session)

    async def get(self, user: User) -> BillingProfile:
        profile = await self._invoices.get_billing_profile(user.id)
        if profile is None:
            raise NotFoundError("Billing details not found")
        return profile

    async def save(self, user: User, payload: BillingProfileUpdate) -> BillingProfile:
        profile = await self._invoices.get_billing_profile(user.id)
        if profile is None:
            profile = BillingProfile(user_id=user.id)
            self._invoices.add_billing_profile(profile)
        profile.company_name = payload.company_name
        profile.tax_id = payload.tax_id
        profile.street = payload.street
        profile.postal_code = payload.postal_code
        profile.city = payload.city
        await self._session.commit()
        await self._session.refresh(profile)
        return profile

    async def delete(self, user: User) -> None:
        profile = await self.get(user)
        await self._invoices.delete_billing_profile(profile)
        await self._session.commit()
