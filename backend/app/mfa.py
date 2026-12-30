"""Time-based one-time codes (RFC 6238), each usable once."""

import base64
import hmac
import struct
import time
from secrets import token_urlsafe

from sqlalchemy import or_, update

from .models import User

STEP_SECONDS = 30


def new_secret() -> str:
    return base64.b32encode(token_urlsafe(20).encode()[:20]).decode().rstrip("=")


def totp_code(secret: str, timestamp: int | None = None) -> str:
    counter = int((timestamp or time.time()) // STEP_SECONDS)
    key = base64.b32decode(secret + "=" * ((8 - len(secret) % 8) % 8), casefold=True)
    digest = hmac.new(key, struct.pack(">Q", counter), "sha1").digest()
    offset = digest[-1] & 0x0F
    value = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{value:06d}"


def matching_counter(secret: str | None, otp: str | None) -> int | None:
    """Return the time step a code belongs to, allowing one step of clock drift."""
    if not secret or not otp or not otp.isascii():
        return None
    now = int(time.time())
    for drift in (-1, 0, 1):
        timestamp = now + drift * STEP_SECONDS
        if hmac.compare_digest(totp_code(secret, timestamp), otp):
            return timestamp // STEP_SECONDS
    return None


def consume_totp(db, user: User, otp: str | None) -> bool:
    """Accept a code for the active secret once; the caller commits.

    The conditional update makes two simultaneous uses of one code race safely.
    """
    counter = matching_counter(user.mfa_secret, otp)
    if counter is None:
        return False
    used = db.execute(update(User).where(
        User.id == user.id, or_(User.mfa_last_counter.is_(None), User.mfa_last_counter < counter),
    ).values(mfa_last_counter=counter).execution_options(synchronize_session=False))
    return used.rowcount == 1
