"""Email domain verification: blocks disposable providers and non-existent DNS domains."""

import dns.exception
import dns.resolver

from services.api.core.config import get_settings
from services.api.core.exceptions import AppError

DISPOSABLE_EMAIL_DOMAINS = frozenset(
    {
        "mailinator.com",
        "tempmail.com",
        "temp-mail.org",
        "guerrillamail.com",
        "guerrillamail.net",
        "sharklasers.com",
        "yopmail.com",
        "10minutemail.com",
        "trashmail.com",
        "maildrop.cc",
        "fakeinbox.com",
        "throwawaymail.com",
        "getnada.com",
        "dispostable.com",
        "mintemail.com",
        "mailnesia.com",
        "emailondeck.com",
        "mohmal.com",
        "burnermail.io",
        "inboxkitten.com",
        "mailcatch.com",
    }
)


def is_disposable_domain(domain: str) -> bool:
    d = domain.strip().lower().rstrip(".")
    return d in DISPOSABLE_EMAIL_DOMAINS or any(
        d.endswith(f".{blocked}") for blocked in DISPOSABLE_EMAIL_DOMAINS
    )


def verify_email_domain_accepts_mail(email: str, *, skip_dns_in_test: bool = True) -> None:
    """Reject disposable email domains and domains with no valid MX/A mail records."""
    parts = email.strip().lower().split("@")
    if len(parts) != 2 or not parts[1]:
        raise AppError("INVALID_EMAIL", "Enter a valid email address.")
    domain = parts[1].rstrip(".")

    if is_disposable_domain(domain):
        raise AppError(
            "DISPOSABLE_EMAIL_BLOCKED",
            "Temporary or disposable email addresses are not allowed. Use a real email address.",
        )

    if skip_dns_in_test and get_settings().app_env == "test":
        return

    resolver = dns.resolver.Resolver()
    resolver.timeout = 2.5
    resolver.lifetime = 3.0

    # 1. Check MX records (standard mail routing)
    try:
        answers = resolver.resolve(domain, "MX")
        if any(str(r.exchange).strip(".") for r in answers):
            return
    except dns.resolver.NXDOMAIN:
        raise AppError(
            "INVALID_EMAIL_DOMAIN",
            f"The email domain '{domain}' does not exist. Please check your email address.",
        ) from None
    except (dns.resolver.NoAnswer, dns.resolver.NoNameservers, dns.exception.Timeout):
        pass
    except Exception:
        return

    # 2. RFC 5321 fallback: check A / AAAA record only if MX had NoAnswer
    for rtype in ("A", "AAAA"):
        try:
            ans = resolver.resolve(domain, rtype)
            if ans:
                return
        except dns.resolver.NXDOMAIN:
            raise AppError(
                "INVALID_EMAIL_DOMAIN",
                f"The email domain '{domain}' does not exist. Please check your email address.",
            ) from None
        except dns.resolver.NoAnswer:
            continue
        except (dns.resolver.NoNameservers, dns.exception.Timeout):
            # Fail open on transient DNS outage so real users aren't blocked
            return
        except Exception:
            return

    raise AppError(
        "INVALID_EMAIL_DOMAIN",
        f"The email domain '{domain}' cannot receive emails. Please use a valid email address.",
    )
