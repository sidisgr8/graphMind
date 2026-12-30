"""Email delivery abstraction: Resend HTTPS API, SMTP (STARTTLS/SSL), and safe console mode."""

import html
import re
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage as MimeEmailMessage

import httpx

from services.api.core.config import get_settings
from services.api.core.logging import get_logger

logger = get_logger("graphmind.email")

_HEADER_CTRL_RE = re.compile(r"[\r\n]+")
_TOKEN_REDACT_RE = re.compile(r"(token=)[^&\s\"'>]+", re.IGNORECASE)


def _clean_header(value: str) -> str:
    """Prevent CRLF email header injection."""
    return _HEADER_CTRL_RE.sub(" ", value).strip()


def _redact_tokens(text: str) -> str:
    """Never leak raw password-reset or email-verification tokens into log streams."""
    return _TOKEN_REDACT_RE.sub(r"\1[REDACTED]", text)


def _render_html(subject: str, body_text: str, action_url: str | None = None) -> str:
    safe_subject = html.escape(subject)
    safe_body = html.escape(body_text).replace("\n", "<br/>")
    button_html = ""
    if action_url and (action_url.startswith("https://") or action_url.startswith("http://")):
        safe_url = html.escape(action_url, quote=True)
        button_html = (
            f'<p style="margin:24px 0">'
            f'<a href="{safe_url}" style="display:inline-block;background:#1C3D5A;color:#ffffff;'
            f"text-decoration:none;font-weight:600;font-size:14px;padding:11px 22px;"
            f'border-radius:6px;">Open link</a></p>'
            f'<p style="font-size:12px;color:#64748B;word-break:break-all;">'
            f"Or copy this link into your browser:<br/>{safe_url}</p>"
        )
    return (
        '<!doctype html><html><body style="margin:0;padding:24px;background:#FAF9F7;'
        'font-family:Inter,system-ui,-apple-system,sans-serif;color:#131820;">'
        '<div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E2DC;'
        'border-radius:8px;overflow:hidden;">'
        '<div style="background:#1C3D5A;padding:18px 24px;color:#FFFFFF;'
        'font-family:Georgia,serif;font-size:20px;font-weight:600;">GraphMind</div>'
        '<div style="padding:24px;">'
        f'<h2 style="margin:0 0 12px;font-size:18px;color:#131820;">{safe_subject}</h2>'
        f'<p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">{safe_body}</p>'
        f"{button_html}"
        '<hr style="border:none;border-top:1px solid #E4E2DC;margin:24px 0 14px;"/>'
        '<p style="margin:0;font-size:11px;color:#7A8494;">'
        "If you did not request this email, you can safely ignore it."
        "</p></div></div></body></html>"
    )


@dataclass
class EmailMessage:
    to: str
    subject: str
    body_text: str
    action_url: str | None = None


class EmailSender:
    """Delivers transactional emails via Resend API, SMTP, or redacted console logging."""

    def is_live_delivery_configured(self) -> bool:
        settings = get_settings()
        if settings.email_backend == "resend" and settings.resend_api_key.strip():
            return True
        if settings.email_backend == "smtp" and settings.smtp_host.strip():
            return True
        # Auto-enable if credentials were set on Azure even without switching EMAIL_BACKEND
        if settings.resend_api_key.strip() or settings.smtp_host.strip():
            return True
        return False

    def send(self, message: EmailMessage) -> bool:
        settings = get_settings()
        recipient = _clean_header(message.to)
        subject = _clean_header(message.subject)
        sender = _clean_header(settings.email_from)
        html_body = _render_html(subject, message.body_text, message.action_url)

        use_resend = (
            settings.email_backend == "resend" or bool(settings.resend_api_key.strip())
        ) and bool(settings.resend_api_key.strip())
        use_smtp = (
            settings.email_backend == "smtp" or bool(settings.smtp_host.strip())
        ) and bool(settings.smtp_host.strip())

        if use_resend:
            try:
                resp = httpx.post(
                    "https://api.resend.com/emails",
                    headers={
                        "Authorization": f"Bearer {settings.resend_api_key.strip()}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": sender,
                        "to": [recipient],
                        "subject": subject,
                        "text": message.body_text,
                        "html": html_body,
                    },
                    timeout=12.0,
                )
                if 200 <= resp.status_code < 300:
                    logger.info("email_sent_resend", recipient=recipient, subject=subject)
                    return True
                logger.error(
                    "email_resend_failed",
                    status_code=resp.status_code,
                    recipient=recipient,
                    subject=subject,
                )
                return False
            except Exception as exc:
                logger.error(
                    "email_resend_error",
                    recipient=recipient,
                    subject=subject,
                    error=type(exc).__name__,
                )
                return False

        if use_smtp:
            mime = MimeEmailMessage()
            mime["From"] = sender
            mime["To"] = recipient
            mime["Subject"] = subject
            mime.set_content(message.body_text)
            mime.add_alternative(html_body, subtype="html")
            try:
                if settings.smtp_port == 465 and not settings.smtp_use_tls:
                    with smtplib.SMTP_SSL(
                        settings.smtp_host.strip(), settings.smtp_port, timeout=12.0
                    ) as server:
                        if settings.smtp_username:
                            server.login(settings.smtp_username, settings.smtp_password)
                        server.send_message(mime)
                else:
                    with smtplib.SMTP(
                        settings.smtp_host.strip(), settings.smtp_port, timeout=12.0
                    ) as server:
                        server.ehlo()
                        if settings.smtp_use_tls:
                            server.starttls()
                            server.ehlo()
                        if settings.smtp_username:
                            server.login(settings.smtp_username, settings.smtp_password)
                        server.send_message(mime)
                logger.info("email_sent_smtp", recipient=recipient, subject=subject)
                return True
            except Exception as exc:
                logger.error(
                    "email_smtp_error",
                    recipient=recipient,
                    subject=subject,
                    error=type(exc).__name__,
                )
                return False

        # Safe fallback: redact sensitive reset/verify tokens in production/staging logs
        preview = (
            message.body_text[:200]
            if settings.app_env in ("development", "test")
            else _redact_tokens(message.body_text)[:200]
        )
        log_fn = logger.warning if settings.is_production else logger.info
        log_fn(
            "email_dispatched_console",
            recipient=recipient,
            subject=subject,
            preview=preview,
            delivery_configured=False,
        )
        return False


email_sender = EmailSender()
