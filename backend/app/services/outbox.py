import uuid
from dataclasses import dataclass

from app.core.email import EmailTemplate
from app.workers.queue import TaskQueue
from app.ws.events import EventPublisher, RealtimeEvent


@dataclass(frozen=True)
class OutgoingEvent:
    channel: str
    event: RealtimeEvent


@dataclass(frozen=True)
class OutgoingEmail:
    template: EmailTemplate
    recipient: str
    context: dict[str, str]


class Outbox:
    def __init__(self, publisher: EventPublisher, task_queue: TaskQueue) -> None:
        self._publisher = publisher
        self._task_queue = task_queue
        self._events: list[OutgoingEvent] = []
        self._emails: list[OutgoingEmail] = []
        self._attachments: list[uuid.UUID] = []
        self._invoices: list[uuid.UUID] = []

    def add_event(self, channel: str, event: RealtimeEvent) -> None:
        self._events.append(OutgoingEvent(channel=channel, event=event))

    def add_email(self, template: EmailTemplate, recipient: str, context: dict[str, str]) -> None:
        self._emails.append(OutgoingEmail(template=template, recipient=recipient, context=context))

    def add_attachment_processing(self, attachment_id: uuid.UUID) -> None:
        self._attachments.append(attachment_id)

    def add_invoice_rendering(self, invoice_id: uuid.UUID) -> None:
        self._invoices.append(invoice_id)

    def discard(self) -> None:
        self._events.clear()
        self._emails.clear()
        self._attachments.clear()
        self._invoices.clear()

    async def flush(self) -> None:
        events, emails, attachments, invoices = (
            list(self._events),
            list(self._emails),
            list(self._attachments),
            list(self._invoices),
        )
        self.discard()
        for item in events:
            await self._publisher.publish(item.channel, item.event)
        for email in emails:
            await self._task_queue.enqueue_email(
                template=email.template,
                recipient=email.recipient,
                context=email.context,
            )
        for attachment_id in attachments:
            await self._task_queue.enqueue_attachment_processing(attachment_id)
        for invoice_id in invoices:
            await self._task_queue.enqueue_invoice_rendering(invoice_id)
