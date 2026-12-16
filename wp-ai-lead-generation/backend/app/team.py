"""Team invites through Supabase Auth.

Supabase emails the person a link; they open the dashboard from it and choose their own
password (nobody else ever sees it). Needs SUPABASE_SERVICE_ROLE_KEY on the API - without it
an admin can still add the person and send the invite from the Supabase dashboard
(Authentication -> Users -> Invite user).
"""
from __future__ import annotations

import httpx

from .config import settings


class InviteError(RuntimeError):
    pass


def invites_configured() -> bool:
    return bool(settings.supabase_url and settings.supabase_service_role_key)


def send_invite(email: str, name: str | None = None) -> str:
    """Returns "invited", or "already_user" when the person already has a login."""
    if not invites_configured():
        raise InviteError("Invites need SUPABASE_SERVICE_ROLE_KEY on the API (Vercel settings). "
                          "Until then, invite them from Supabase -> Authentication -> Users -> Invite user.")
    key = settings.supabase_service_role_key
    try:
        r = httpx.post(f"{settings.supabase_url}/auth/v1/invite",
                       params={"redirect_to": settings.dashboard_url},
                       headers={"apikey": key, "Authorization": f"Bearer {key}"},
                       json={"email": email, "data": {"name": name} if name else {}}, timeout=15)
    except httpx.HTTPError as exc:
        raise InviteError("Could not reach Supabase Auth") from exc
    if r.status_code in (200, 201):
        return "invited"
    text = r.text.lower()
    if r.status_code == 422 or "already" in text:
        return "already_user"            # they can sign in, or use "Forgot password" on the login page
    raise InviteError(f"Supabase refused the invite (HTTP {r.status_code})")
