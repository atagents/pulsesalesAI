from fastapi import Header, HTTPException, status
from .config import settings


def require_token(authorization: str | None = Header(None)):
    """Single-tenant API token auth. Replace with proper auth (Clerk, Keycloak) in iter 2."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    token = authorization.split(" ", 1)[1]
    if token != settings.api_token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    return True
