"""User management + credential login for the dashboard.

These endpoints are machine-to-machine: only the Next.js server calls them (it
holds the API token and gates the admin UI). The browser never reaches them
directly — the backend isn't publicly exposed, and the dashboard middleware
restricts /api/v1/users* to admin sessions.

Passwords are hashed with PBKDF2-HMAC-SHA256 (stdlib, no extra deps).
"""
from __future__ import annotations
import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import require_token
from ..db import get_db
from ..models import User

# Capability keys a user can be granted. Sections gate page/nav visibility;
# capabilities gate actions. `manage_users` is intentionally NOT here — it's
# implied by role="admin" so a demo account can never mint or delete users.
SECTION_PERMISSIONS = ["overview", "leads", "calls", "analytics", "workflows", "live_call", "settings"]
CAPABILITY_PERMISSIONS = ["edit", "trigger_calls"]
ALL_PERMISSIONS = SECTION_PERMISSIONS + CAPABILITY_PERMISSIONS

router = APIRouter(prefix="/v1/users", tags=["users"], dependencies=[Depends(require_token)])
auth_router = APIRouter(prefix="/v1/auth", tags=["auth"], dependencies=[Depends(require_token)])


# ---- password hashing (PBKDF2, stdlib) -------------------------------------
_ITER = 200_000


def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, _ITER)
    return f"pbkdf2_sha256${_ITER}${salt.hex()}${dk.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _algo, iters, salt_hex, hash_hex = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt_hex), int(iters))
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


# ---- schemas ----------------------------------------------------------------
class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    email: str
    name: str | None
    role: str
    permissions: list[str]
    disabled: bool
    expires_at: datetime | None
    created_at: datetime


class UserCreate(BaseModel):
    email: str
    name: str | None = None
    role: str = "demo"            # admin | demo
    permissions: list[str] | None = None  # None -> all (full-access default)
    password: str | None = None  # None -> a strong one is generated and returned once
    expires_at: datetime | None = None


class UserUpdate(BaseModel):
    name: str | None = None
    role: str | None = None
    permissions: list[str] | None = None
    disabled: bool | None = None
    expires_at: datetime | None = None
    password: str | None = None  # set -> reset the password (returned once)


class UserCreated(UserOut):
    # The plaintext password, shown to the admin exactly once at create/reset.
    initial_password: str


class LoginPayload(BaseModel):
    email: str
    password: str


class LoginResult(BaseModel):
    id: uuid.UUID
    email: str
    name: str | None
    role: str
    permissions: list[str]


def _clean_perms(role: str, perms: list[str] | None) -> list[str]:
    if role == "admin":
        return list(ALL_PERMISSIONS)        # admins implicitly get everything
    if perms is None:
        return list(ALL_PERMISSIONS)        # full-access default for new demo users
    return [p for p in perms if p in ALL_PERMISSIONS]


def _validate_role(role: str) -> str:
    if role not in ("admin", "demo"):
        raise HTTPException(400, "role must be 'admin' or 'demo'")
    return role


# ---- login ------------------------------------------------------------------
@auth_router.post("/login", response_model=LoginResult)
def login(payload: LoginPayload, db: Session = Depends(get_db)):
    user = db.scalars(select(User).where(User.email == payload.email.lower())).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    if user.disabled:
        raise HTTPException(403, "Account is disabled")
    if user.expires_at and datetime.now(timezone.utc) > user.expires_at:
        raise HTTPException(403, "Account has expired")
    return LoginResult(
        id=user.id, email=user.email, name=user.name,
        role=user.role, permissions=user.permissions or [],
    )


# ---- CRUD -------------------------------------------------------------------
@router.get("", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db)):
    return db.scalars(select(User).order_by(User.created_at.desc())).all()


@router.post("", response_model=UserCreated, status_code=201)
def create_user(payload: UserCreate, db: Session = Depends(get_db)):
    email = payload.email.lower()
    if db.scalars(select(User).where(User.email == email)).first():
        raise HTTPException(409, "A user with that email already exists")
    role = _validate_role(payload.role)
    pw = payload.password or secrets.token_urlsafe(9)
    user = User(
        email=email,
        name=payload.name,
        password_hash=hash_password(pw),
        role=role,
        permissions=_clean_perms(role, payload.permissions),
        expires_at=payload.expires_at,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserCreated(**UserOut.model_validate(user).model_dump(), initial_password=pw)


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: uuid.UUID, payload: UserUpdate, db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if payload.name is not None:
        user.name = payload.name
    if payload.role is not None:
        user.role = _validate_role(payload.role)
    if payload.disabled is not None:
        user.disabled = payload.disabled
    if payload.expires_at is not None:
        user.expires_at = payload.expires_at
    # Re-clean perms whenever role or permissions change.
    if payload.permissions is not None or payload.role is not None:
        user.permissions = _clean_perms(user.role, payload.permissions if payload.permissions is not None else user.permissions)
    if payload.password:
        user.password_hash = hash_password(payload.password)
    db.commit()
    db.refresh(user)
    return user


class PasswordReset(BaseModel):
    id: uuid.UUID
    initial_password: str


@router.post("/{user_id}/reset_password", response_model=PasswordReset)
def reset_password(user_id: uuid.UUID, db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    pw = secrets.token_urlsafe(9)
    user.password_hash = hash_password(pw)
    db.commit()
    return PasswordReset(id=user.id, initial_password=pw)


@router.delete("/{user_id}", status_code=204)
def delete_user(user_id: uuid.UUID, db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    db.delete(user)
    db.commit()
