"""Email delivery abstraction (console/log backend in dev; SMTP/ACS in production)."""

from dataclasses import dataclass

from services.api.core.logging import get_logger

logger = get_logger("graphmind.email")


@dataclass
class EmailMessage:
    to: str
    subject: str
    body_text: str


class EmailSender:
    """Dev-safe email sender that logs messages instead of silently dropping them."""

    def send(self, message: EmailMessage) -> None:
        logger.info(
            "email_dispatched_console",
            recipient=message.to,
            subject=message.subject,
            preview=message.body_text[:200],
        )


email_sender = EmailSender()
