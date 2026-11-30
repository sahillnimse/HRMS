"""Authentication, refresh token rotation/revocation, account self-service, admin team management, and password reset."""

from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, require_role
from app.core.config import settings
from app.core.rate_limit import login_rate_limiter
from app.core.security import (
    create_access_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.crud.user import (
    authenticate_user,
    create_user,
    get_refresh_token,
    get_user_by_email,
    get_user_by_id,
    issue_refresh_token,
    list_users,
    revoke_all_user_refresh_tokens,
    revoke_refresh_token,
)
from app.models.settings import PasswordResetToken
from app.models.user import RefreshToken, User, UserRole
from app.models.workflow import Interview, InterviewParticipant, InterviewStatus
from app.schemas.auth import (
    ActiveSessionResponse,
    ForgotPasswordRequest,
    LoginRequest,
    PasswordChangeRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserAdminUpdate,
    UserAdminUpdateResponse,
    UserCreate,
    UserPreferencesUpdate,
    UserResponse,
    UserSelfUpdate,
)
from app.services.audit import record_audit
from app.services.email_sender import email_sender
from app.services.totp import (
    build_otpauth_uri,
    consume_recovery_code,
    generate_recovery_codes,
    generate_totp_secret,
    verify_totp,
)

router = APIRouter()

RESET_TOKEN_EXPIRE_MINUTES = 30
IDENTICAL_FORGOT_MESSAGE = (
    "If an active account exists for that email address, a password reset link has been sent."
)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        max_age=max_age,
        path="/api/v1/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        path="/api/v1/auth",
    )


def _hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


async def _create_and_send_reset_link(db: AsyncSession, user: User) -> str:
    """Create a 30-min single-use hashed reset token and send it via EmailSender."""
    raw = secrets.token_urlsafe(36)
    token_row = PasswordResetToken(
        user_id=user.id,
        token_hash=_hash_reset_token(raw),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_EXPIRE_MINUTES),
    )
    db.add(token_row)
    await db.commit()

    base = (settings.FRONTEND_URL or "http://localhost:5173").rstrip("/")
    reset_url = f"{base}/login?reset_token={raw}"
    await email_sender.send_email(
        to_email=user.email,
        subject="[HRMS AI] Password Reset Link",
        body=(
            f"Hi {user.full_name or user.email},\n\n"
            f"Use the single-use link below to reset your HRMS AI password (valid for {RESET_TOKEN_EXPIRE_MINUTES} minutes):\n\n"
            f"{reset_url}\n\n"
            "If you did not request this, you can safely ignore this email."
        ),
    )
    return raw


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Authenticate with email + password, enforce rate limiting & lockout, issue a
    short-lived JWT access token, and set an httpOnly refresh cookie.
    """
    ip = _client_ip(request)
    email = str(payload.email)

    retry_after = login_rate_limiter.check_blocked(ip, email)
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = await authenticate_user(db, email, payload.password)
    if not user:
        lock_secs = login_rate_limiter.record_failure(ip, email)
        if lock_secs is not None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed login attempts. Account temporarily locked.",
                headers={"Retry-After": str(lock_secs)},
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # D7: TOTP 2FA verification when enabled for the user
    if user.totp_enabled and user.totp_secret:
        code = (payload.totp_code or "").strip()
        if not code:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="2FA_REQUIRED",
            )
        ok_totp = verify_totp(user.totp_secret, code)
        if not ok_totp:
            ok_rec, remaining = consume_recovery_code(user.totp_recovery_hashes or [], code)
            if not ok_rec:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid 2FA verification code",
                )
            user.totp_recovery_hashes = remaining

    login_rate_limiter.record_success(ip, email)

    user.last_login_at = datetime.now(timezone.utc)
    db.add(user)
    await db.commit()
    await db.refresh(user)

    access_token = create_access_token({"sub": str(user.id), "role": user.role.value})
    raw_refresh = await issue_refresh_token(
        db,
        user_id=user.id,
        ip_address=ip,
        user_agent=request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, raw_refresh)

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_session(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Rotate the httpOnly refresh cookie and return a fresh short-lived access token.
    Replaying a revoked refresh token revokes all active sessions for that user.
    """
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token",
        )

    record = await get_refresh_token(db, raw_refresh)
    if not record:
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    # Reuse detection: if an already-revoked token is presented, revoke all user sessions
    if record.revoked_at is not None:
        await revoke_all_user_refresh_tokens(db, record.user_id)
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token reuse detected. Please sign in again.",
        )

    if record.expires_at <= datetime.now(timezone.utc):
        await revoke_refresh_token(db, record)
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expired",
        )

    user = await get_user_by_id(db, record.user_id)
    if not user or not user.is_active:
        await revoke_refresh_token(db, record)
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
        )

    # Rotate refresh token
    await revoke_refresh_token(db, record)
    new_refresh = await issue_refresh_token(
        db,
        user_id=user.id,
        ip_address=_client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, new_refresh)

    access_token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Revoke the current refresh token (if present) and clear the refresh cookie."""
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if raw_refresh:
        record = await get_refresh_token(db, raw_refresh)
        if record and record.revoked_at is None:
            await revoke_refresh_token(db, record)
    _clear_refresh_cookie(response)
    return None


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
async def logout_all(
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revoke every active refresh session for the authenticated user."""
    await revoke_all_user_refresh_tokens(db, current_user.id)
    _clear_refresh_cookie(response)
    return None


# ---------------------------------------------------------------------------
# Phase B6 — Forgot / Reset Password (Public, rate-limited, single-use 30m)
# ---------------------------------------------------------------------------


@router.post("/forgot-password", response_model=dict)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Issue a single-use 30m password-reset token with identical response for unknown emails."""
    ip = _client_ip(request)
    email = str(payload.email).strip().lower()
    rate_key = f"pwdreset:{email}"

    retry_after = login_rate_limiter.check_blocked(ip, rate_key)
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset requests. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )
    login_rate_limiter.record_failure(ip, rate_key)

    user = await get_user_by_email(db, email)
    if user and user.is_active:
        await _create_and_send_reset_link(db, user)
        await record_audit(
            db,
            user_id=user.id,
            action="password_reset_requested",
            entity="user",
            entity_id=user.id,
            metadata={"channel": "self_service"},
        )

    return {"message": IDENTICAL_FORGOT_MESSAGE}


@router.post("/reset-password", response_model=dict)
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Consume a single-use password reset token, update password, and revoke all sessions."""
    token_hash = _hash_reset_token(payload.token.strip())
    row = (
        await db.execute(
            select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
        )
    ).scalar_one_or_none()

    now = datetime.now(timezone.utc)
    if not row or row.used_at is not None or row.expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset link is invalid or has expired.",
        )

    user = await get_user_by_id(db, row.user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account is no longer active.",
        )

    user.password_hash = hash_password(payload.new_password)
    row.used_at = now
    db.add(user)
    db.add(row)
    await db.commit()
    await revoke_all_user_refresh_tokens(db, user.id)

    await record_audit(
        db,
        user_id=user.id,
        action="password_reset_completed",
        entity="user",
        entity_id=user.id,
        metadata={"sessions_revoked": True},
    )
    return {"message": "Password updated successfully. Please sign in with your new password."}


# ---------------------------------------------------------------------------
# Phase B2 — Authenticated Account Self-Service (`/me`, password, sessions)
# ---------------------------------------------------------------------------


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    """Return the currently authenticated user's profile."""
    return current_user


@router.patch("/me", response_model=UserResponse)
async def update_my_profile(
    payload: UserSelfUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the authenticated user's display name."""
    before_name = current_user.full_name
    current_user.full_name = payload.full_name.strip()
    db.add(current_user)
    await db.commit()
    await db.refresh(current_user)
    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="user",
        entity_id=current_user.id,
        metadata={"before_name": before_name, "after_name": current_user.full_name},
    )
    return current_user


@router.post("/me/change-password", response_model=dict)
async def change_my_password(
    payload: PasswordChangeRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Change own password (verifies current password and revokes all other active sessions)."""
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    db.add(current_user)
    await db.commit()

    # Revoke all previous sessions and issue a fresh cookie for this current session
    await revoke_all_user_refresh_tokens(db, current_user.id)
    new_refresh = await issue_refresh_token(
        db,
        user_id=current_user.id,
        ip_address=_client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, new_refresh)

    await record_audit(
        db,
        user_id=current_user.id,
        action="change_password",
        entity="user",
        entity_id=current_user.id,
        metadata={"other_sessions_revoked": True},
    )
    return {"message": "Password changed. All other active sessions have been signed out."}


@router.get("/me/sessions", response_model=List[ActiveSessionResponse])
async def list_my_sessions(
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List active refresh sessions for the authenticated user."""
    now = datetime.now(timezone.utc)
    raw_cookie = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    current_hash = hash_refresh_token(raw_cookie) if raw_cookie else None

    rows = (
        await db.execute(
            select(RefreshToken)
            .where(
                RefreshToken.user_id == current_user.id,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.expires_at > now,
            )
            .order_by(RefreshToken.created_at.desc())
        )
    ).scalars().all()
    return [
        ActiveSessionResponse(
            id=r.id,
            ip_address=r.ip_address,
            user_agent=r.user_agent,
            created_at=r.created_at,
            expires_at=r.expires_at,
            is_current=bool(current_hash and r.token_hash == current_hash),
        )
        for r in rows
    ]


@router.delete("/me/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_my_session(
    session_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revoke one specific refresh session belonging to the authenticated user."""
    row = (
        await db.execute(
            select(RefreshToken).where(
                RefreshToken.id == session_id,
                RefreshToken.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    await revoke_refresh_token(db, row)
    await record_audit(
        db,
        user_id=current_user.id,
        action="revoke_session",
        entity="refresh_token",
        entity_id=session_id,
        metadata={},
    )
    return None


@router.patch("/me/preferences", response_model=UserResponse)
async def update_my_preferences(
    payload: UserPreferencesUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the authenticated user's UI preferences (theme, density, notifications)."""
    before = dict(current_user.preferences or {})
    merged = dict(before)
    updates = payload.model_dump(exclude_none=True)
    if "notifications" in updates and isinstance(before.get("notifications"), dict):
        merged["notifications"] = {**before["notifications"], **updates.pop("notifications")}
    merged.update(updates)
    current_user.preferences = merged
    db.add(current_user)
    await db.commit()
    await db.refresh(current_user)

    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="user_preferences",
        entity_id=current_user.id,
        metadata={"updated_keys": sorted(payload.model_dump(exclude_none=True).keys())},
    )
    return current_user


# ---------------------------------------------------------------------------
# Phase B3 — Admin Team Management (`/users`)
# ---------------------------------------------------------------------------


@router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_user_endpoint(
    user_in: UserCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: create a new user account."""
    existing = await get_user_by_email(db, user_in.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        )
    created = await create_user(
        db,
        email=user_in.email,
        password=user_in.password,
        full_name=user_in.full_name,
        role=user_in.role,
        is_active=user_in.is_active,
    )
    await record_audit(
        db,
        user_id=current_user.id,
        action="create",
        entity="user",
        entity_id=created.id,
        metadata={"role": created.role.value, "is_active": created.is_active},
    )
    return created


@router.get("/users", response_model=List[UserResponse])
async def list_users_endpoint(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: list all users."""
    return await list_users(db)


@router.patch("/users/{user_id}", response_model=UserAdminUpdateResponse)
async def admin_update_user_endpoint(
    user_id: UUID,
    payload: UserAdminUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """
    Admin-only: edit user's name, role, or active status.
    - Blocks self-demotion and self-deactivation.
    - Protects the last active admin in the workspace.
    - Immediately revokes refresh tokens when role changes or user is deactivated (R7).
    - Reports upcoming scheduled interviews count so admin can reassign them.
    """
    target = await get_user_by_id(db, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    next_role = payload.role if payload.role is not None else target.role
    next_active = payload.is_active if payload.is_active is not None else target.is_active

    # Guard against self-demotion or self-deactivation
    if target.id == current_user.id:
        if next_role != UserRole.admin:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot demote your own admin account.",
            )
        if not next_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own admin account.",
            )

    # Guard against losing the last active admin
    if target.role == UserRole.admin and target.is_active:
        if next_role != UserRole.admin or not next_active:
            active_admin_count = (
                await db.execute(
                    select(func.count())
                    .select_from(User)
                    .where(User.role == UserRole.admin, User.is_active.is_(True))
                )
            ).scalar_one()
            if active_admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot remove or deactivate the last active admin account.",
                )

    before_summary = {
        "full_name": target.full_name,
        "role": target.role.value,
        "is_active": target.is_active,
    }
    role_changed = next_role != target.role
    deactivated = target.is_active and not next_active

    if payload.full_name is not None:
        target.full_name = payload.full_name.strip()
    target.role = next_role
    target.is_active = next_active
    db.add(target)
    await db.commit()
    await db.refresh(target)

    tokens_revoked = False
    if role_changed or deactivated:
        await revoke_all_user_refresh_tokens(db, target.id)
        tokens_revoked = True

    upcoming_count = 0
    if deactivated:
        now = datetime.now(timezone.utc)
        upcoming_count = int(
            (
                await db.execute(
                    select(func.count(func.distinct(Interview.id)))
                    .select_from(Interview)
                    .join(InterviewParticipant, InterviewParticipant.interview_id == Interview.id)
                    .where(
                        InterviewParticipant.user_id == target.id,
                        Interview.status == InterviewStatus.scheduled.value,
                        Interview.scheduled_at >= now,
                    )
                )
            ).scalar_one()
        )

    await record_audit(
        db,
        user_id=current_user.id,
        action="update",
        entity="user",
        entity_id=target.id,
        metadata={
            "before": before_summary,
            "after": {
                "full_name": target.full_name,
                "role": target.role.value,
                "is_active": target.is_active,
            },
            "tokens_revoked": tokens_revoked,
        },
    )

    return UserAdminUpdateResponse(
        user=UserResponse.model_validate(target),
        tokens_revoked=tokens_revoked,
        upcoming_interviews_count=upcoming_count,
    )


@router.post("/users/{user_id}/reset-link", response_model=dict)
async def admin_send_reset_link(
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: generate and send a 30-minute single-use password reset link to a user."""
    target = await get_user_by_id(db, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if not target.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot send reset link to an inactive user.",
        )

    await _create_and_send_reset_link(db, target)
    await record_audit(
        db,
        user_id=current_user.id,
        action="admin_password_reset_sent",
        entity="user",
        entity_id=target.id,
        metadata={},
    )
    return {"message": f"Password reset link sent to {target.email}."}


# ===========================================================================
# D7: TOTP 2FA & Optional OIDC SSO Status
# ===========================================================================


@router.get("/oidc/config")
async def get_oidc_config():
    """Return non-secret OIDC SSO configuration status (disabled by default)."""
    configured = bool(
        settings.ENABLE_OIDC_SSO
        and settings.OIDC_ISSUER_URL
        and settings.OIDC_CLIENT_ID
        and settings.OIDC_CLIENT_SECRET
    )
    return {
        "enabled": bool(settings.ENABLE_OIDC_SSO),
        "configured": configured,
        "issuer_url": settings.OIDC_ISSUER_URL if configured else None,
        "totp_2fa_enabled": bool(settings.ENABLE_TOTP_2FA),
        "require_admin_2fa": bool(settings.REQUIRE_ADMIN_2FA),
    }


@router.post("/2fa/setup")
async def setup_2fa(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate a new TOTP secret, otpauth URI, and 8 single-use recovery codes (not enabled until verified)."""
    if not settings.ENABLE_TOTP_2FA:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="2FA is disabled (ENABLE_TOTP_2FA=false).")
    secret = generate_totp_secret()
    plain_codes, hashes = generate_recovery_codes(8)
    current_user.totp_secret = secret
    current_user.totp_enabled = False
    current_user.totp_recovery_hashes = hashes
    db.add(current_user)
    await db.commit()
    return {
        "secret": secret,
        "otpauth_uri": build_otpauth_uri(secret, current_user.email),
        "recovery_codes": plain_codes,
    }


@router.post("/2fa/verify-enable")
async def verify_enable_2fa(
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify a 6-digit TOTP code to activate 2FA and revoke all other refresh sessions."""
    if not settings.ENABLE_TOTP_2FA:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="2FA is disabled.")
    code = str(payload.get("code") or "").strip()
    if not current_user.totp_secret or not verify_totp(current_user.totp_secret, code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 6-digit authenticator code.")
    current_user.totp_enabled = True
    db.add(current_user)
    await revoke_all_user_refresh_tokens(db, current_user.id)
    await record_audit(
        db,
        user_id=current_user.id,
        action="enable_2fa",
        entity="user",
        entity_id=current_user.id,
        metadata={"tokens_revoked": True},
        commit=False,
    )
    await db.commit()
    return {"totp_enabled": True, "message": "Two-factor authentication enabled."}


@router.post("/2fa/disable")
async def disable_2fa(
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Disable own 2FA after confirming current password."""
    password = str(payload.get("password") or "")
    if not verify_password(password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
    if settings.REQUIRE_ADMIN_2FA and current_user.role == UserRole.admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admin accounts cannot disable 2FA while REQUIRE_ADMIN_2FA is enabled.",
        )
    current_user.totp_enabled = False
    current_user.totp_secret = None
    current_user.totp_recovery_hashes = []
    db.add(current_user)
    await record_audit(
        db,
        user_id=current_user.id,
        action="disable_2fa",
        entity="user",
        entity_id=current_user.id,
        metadata={},
        commit=False,
    )
    await db.commit()
    return {"totp_enabled": False}


@router.post("/users/{user_id}/reset-2fa")
async def admin_reset_2fa(
    user_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.admin)),
):
    """Admin-only: reset a user's 2FA and revoke their refresh tokens."""
    target = await get_user_by_id(db, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    target.totp_enabled = False
    target.totp_secret = None
    target.totp_recovery_hashes = []
    db.add(target)
    await revoke_all_user_refresh_tokens(db, target.id)
    await record_audit(
        db,
        user_id=current_user.id,
        action="admin_reset_2fa",
        entity="user",
        entity_id=target.id,
        metadata={"tokens_revoked": True},
        commit=False,
    )
    await db.commit()
    return {"message": f"2FA reset for {target.email}."}
