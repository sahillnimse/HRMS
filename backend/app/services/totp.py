"""Pure-Python RFC 6238 TOTP (Time-based One-Time Password) & recovery codes — zero external deps."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from typing import List, Optional, Tuple
from urllib.parse import quote


def generate_totp_secret() -> str:
    """Generate a 160-bit Base32 secret (compatible with Google Authenticator, Authy, 1Password)."""
    raw = secrets.token_bytes(20)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def build_otpauth_uri(secret: str, email: str, issuer: str = "HRMS AI") -> str:
    label = quote(f"{issuer}:{email}")
    iss = quote(issuer)
    return f"otpauth://totp/{label}?secret={secret}&issuer={iss}&algorithm=SHA1&digits=6&period=30"


def _decode_b32(secret: str) -> bytes:
    cleaned = secret.strip().upper().replace(" ", "")
    padding = (-len(cleaned)) % 8
    return base64.b32decode(cleaned + ("=" * padding), casefold=True)


def totp_code(secret: str, for_time: Optional[float] = None, step: int = 30, digits: int = 6) -> str:
    """Compute a 6-digit RFC 6238 TOTP code."""
    key = _decode_b32(secret)
    ts = time.time() if for_time is None else for_time
    counter = int(ts // step)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    truncated = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(truncated % (10**digits)).zfill(digits)


def verify_totp(secret: str, code: str, *, valid_window: int = 1, for_time: Optional[float] = None) -> bool:
    """Verify a 6-digit TOTP code across [-valid_window, +valid_window] 30-second steps."""
    cleaned = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(cleaned) != 6 or not secret:
        return False
    base_ts = time.time() if for_time is None else for_time
    for offset in range(-valid_window, valid_window + 1):
        expected = totp_code(secret, for_time=base_ts + (offset * 30))
        if hmac.compare_digest(expected, cleaned):
            return True
    return False


def _hash_recovery(code: str) -> str:
    normalized = code.strip().upper().replace("-", "").replace(" ", "")
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def generate_recovery_codes(count: int = 8) -> Tuple[List[str], List[str]]:
    """Return (plain_codes, sha256_hashes) for single-use 2FA recovery."""
    plain: List[str] = []
    hashes: List[str] = []
    for _ in range(count):
        part1 = secrets.token_hex(2).upper()
        part2 = secrets.token_hex(2).upper()
        code = f"{part1}-{part2}"
        plain.append(code)
        hashes.append(_hash_recovery(code))
    return plain, hashes


def consume_recovery_code(stored_hashes: List[str], code: str) -> Tuple[bool, List[str]]:
    """Check and consume a single-use recovery code. Returns (matched, remaining_hashes)."""
    if not code or not stored_hashes:
        return False, list(stored_hashes or [])
    candidate_hash = _hash_recovery(code)
    for idx, h in enumerate(stored_hashes):
        if hmac.compare_digest(h, candidate_hash):
            remaining = [val for i, val in enumerate(stored_hashes) if i != idx]
            return True, remaining
    return False, list(stored_hashes)
