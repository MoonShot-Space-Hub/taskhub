"""Dashboard login: Supabase Auth tokens + team roles.

The frontend signs in with Supabase Auth and sends the access token as
``Authorization: Bearer <token>``. We ask Supabase who the token belongs to, then look up
the person's role:
  * ``admin``   - email in ADMIN_EMAILS (server setting), or an active admin in team_members
  * ``support`` - an active support member in team_members
Anyone else gets 403. Anyone can create a Supabase account with the public key, so this
check - not the login itself - is what protects the data.
"""
from __future__ import annotations

import time

import httpx
from fastapi import Depends, Header, HTTPException, status

from .config import settings

_cache: dict[str, tuple[str, float]] = {}
_TTL = 300
_roles: dict[str, tuple[str | None, float]] = {}
_ROLE_TTL = 60                 # role changes on the Team page apply within a minute
ROLES = ("admin", "support")


def _verify_token(token: str) -> str:
    hit = _cache.get(token)
    if hit and hit[1] > time.time():
        return hit[0]
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Auth is not configured on the server")
    try:
        r = httpx.get(f"{settings.supabase_url}/auth/v1/user",
                      headers={"Authorization": f"Bearer {token}", "apikey": settings.supabase_anon_key},
                      timeout=10)
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Could not reach Supabase Auth") from exc
    if r.status_code != 200:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired - please sign in again")
    email = (r.json().get("email") or "").lower()
    if len(_cache) > 1000:
        _cache.clear()
    _cache[token] = (email, time.time() + _TTL)
    return email


def _team_role(email: str) -> str | None:
    """Role from team_members (active members only), cached briefly."""
    hit = _roles.get(email)
    if hit and hit[1] > time.time():
        return hit[0]
    from . import db, repo          # imported here: auth must work even before the DB is configured
    if not db.is_configured():
        return None
    try:
        role = repo.team_member_role(email)
    except Exception:                  # database unreachable: admins (ADMIN_EMAILS) still get in
        return None
    _roles[email] = (role, time.time() + _ROLE_TTL)
    return role


def forget_role(email: str) -> None:
    _roles.pop(email.lower(), None)


def role_for(email: str) -> str | None:
    if settings.auth_disabled or email in settings.admin_emails:
        return "admin"
    return _team_role(email)


def current_user(authorization: str | None = Header(default=None)) -> str:
    if settings.auth_disabled:
        return "local-dev"
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    email = _verify_token(authorization.split(" ", 1)[1].strip())
    if role_for(email) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"{email} is not on the team - ask an admin to add you")
    return email


def require_admin(user: str = Depends(current_user)) -> str:
    if role_for(user) != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return user


def is_super_admin(email: str) -> bool:
    """Super admins are the owners set on the server (ADMIN_EMAILS). Only they manage the team:
    add or remove users and change roles. Admins added on the Team page get everything else."""
    return settings.auth_disabled or email in settings.admin_emails


def require_super_admin(user: str = Depends(current_user)) -> str:
    if not is_super_admin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the super admin can manage the team")
    return user
