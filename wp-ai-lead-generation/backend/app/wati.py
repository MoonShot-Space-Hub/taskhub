"""Turn a WATI webhook call into a row for public.wati_messages.

WATI posts one JSON object per event. We keep messages (received and sent) and ignore
status events (delivered / read / failed). Field names vary a little between WATI event
types and versions, so everything is read defensively and the raw payload is kept.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

INBOUND_EVENTS = {"message", "messagereceived", "newcontactmessage"}
OUTBOUND_EVENTS = {"sessionmessagesent", "sessionmessagesent_v2", "templatemessagesent",
                   "templatemessagesent_v2", "messagesent"}
TEXT_KEYS = ("text", "body", "message", "finalText", "caption")


def _first(payload: dict, *keys: str):
    for k in keys:
        v = payload.get(k)
        if v not in (None, ""):
            return v
    return None


def _timestamp(value) -> datetime:
    """WATI sends unix seconds (as number or string) or an ISO date; fall back to now."""
    now = datetime.now(timezone.utc)
    if value in (None, ""):
        return now
    try:
        n = float(value)
        if n > 1e12:          # milliseconds
            n /= 1000
        ts = datetime.fromtimestamp(n, tz=timezone.utc)
    except (TypeError, ValueError):
        try:
            ts = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return now
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
    # Reject nonsense (bad clocks / parsing): keep within a sane window
    if abs((ts - now).total_seconds()) > 400 * 86400:
        return now
    return ts


def reply_title(payload: dict) -> str | None:
    """Title of a tapped quick-reply button or list option. WATI sends these with text = null and
    the choice in listReply / buttonReply / interactiveButtonReply."""
    for key in ("buttonReply", "interactiveButtonReply", "listReply"):
        reply = payload.get(key)
        if isinstance(reply, dict):
            title = _first(reply, "title", "text", "payload")
            if title:
                return str(title)
        elif isinstance(reply, str) and reply:
            return reply
    return None


def parse_event(payload: dict) -> dict | None:
    """Return the row to store, or None if this event is not a message we keep."""
    if not isinstance(payload, dict):
        return None
    event = str(_first(payload, "eventType", "event_type", "event") or "").strip()
    key = event.lower()
    if key in INBOUND_EVENTS:
        direction = "out" if payload.get("owner") is True else "in"
    elif key in OUTBOUND_EVENTS:
        direction = "out"
    else:
        return None

    digits = re.sub(r"\D", "", str(_first(payload, "waId", "wa_id", "whatsappNumber", "from") or ""))
    if not 10 <= len(digits) <= 15:
        return None

    msg_type = str(_first(payload, "type", "messageType") or "text")[:40]
    content = _first(payload, *TEXT_KEYS)
    if isinstance(content, dict):
        content = _first(content, "body", "text")
    if content is None and isinstance(payload.get("data"), dict):
        content = _first(payload["data"], "caption", "text", "body")
    if content is None:
        content = reply_title(payload)        # tapped a button / list option: keep what they chose
    sender = _first(payload, "senderName", "sender_name", "name") if direction == "in" else None
    wati_id = _first(payload, "id", "whatsappMessageId", "messageId")

    return {
        "wati_id": f"{key}:{wati_id}" if wati_id else None,
        "event_type": event[:60],
        "wa_digits": digits,
        "phone10": digits[-10:],
        "direction": direction,
        "msg_type": msg_type,
        "content": str(content)[:4000] if content is not None else None,
        "sender_name": str(sender)[:120] if sender else None,
        "created_at": _timestamp(_first(payload, "timestamp", "created", "createdAt")),
    }
