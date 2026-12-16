"""AI chat summaries with Claude.

Claude reads one WhatsApp chat (English / Hinglish / Hindi) and returns a fixed-shape note for
the sales team: what the person wants, how ready they are, objections, program interest and a
suggested next step. The verdict also feeds the weak-supervision label model (weak.py).

Privacy: only message text is sent - never the lead's name, phone or email - and phone numbers,
emails and long digit strings inside the messages are masked first.

Runs from /api/cron/ai-summaries (Supabase pg_cron every minute) on chats with new messages
since their last summary, newest first, a few per call. A chat that fails or is declined is
marked as read anyway, so it is not retried until the person writes again.
"""
from __future__ import annotations

import json
import logging
import re
import time
from datetime import datetime, timezone

from . import repo
from .config import settings

log = logging.getLogger(__name__)

STAGES = ["just_browsing", "interested", "ready_to_buy", "trying_to_pay", "existing_customer",
          "not_interested", "spam_or_unrelated"]
MAX_CHAT_CHARS = 12000           # long chats: keep the most recent messages (the newest matter most)
STEP_SECONDS = 50                # per cron call (Vercel allows 120 s)

SYSTEM_PROMPT = """You read WhatsApp chats between Malkansview (an Indian stock-market and trading
education company: courses, workshops, masterclasses, the #CASHTAGS book) and a person who messaged
its business number. Messages are in English, Hinglish (Hindi in Latin letters) or Hindi.
Lines starting "Person:" are from the person; "Malkansview:" are replies from the company or its bot.

Write a short note for the sales team. Judge only from the chat. Rules for "stage":
- trying_to_pay: wants to pay but the payment, link or QR is failing, and has NOT already paid.
- ready_to_buy: clearly wants to join or buy (asks how to pay, wants to enroll, asks for the link to buy).
- interested: asks about fees, dates, course details or wants a call, but has not decided.
- just_browsing: greetings, vague questions, no real interest shown yet.
- existing_customer: already paid, registered or bought (receipts, "I have paid", "I registered",
  asking for Zoom / community links, recordings, login, book delivery) - support, not a new sale.
- not_interested: says no, no money, wants it only free, thinks it is fake, asks to stop.
- spam_or_unrelated: wrong number, unrelated, or nonsense.
"is_real_lead" is true only for a new prospect who could buy (stage interested, ready_to_buy or
trying_to_pay). Write the summary, what_they_want and next_step in simple English, each at most
2 short sentences. Use "Not mentioned" when the chat does not say."""

SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string", "description": "1-2 sentence summary of the chat"},
        "what_they_want": {"type": "string"},
        "stage": {"type": "string", "enum": STAGES},
        "is_real_lead": {"type": "boolean"},
        "programs": {"type": "array", "items": {"type": "string"},
                     "description": "Programs / products they mention, e.g. ABCT with AI, Trading Plan 2027, #CASHTAGS book"},
        "objections": {"type": "array", "items": {"type": "string"},
                       "description": "e.g. price, no time, trust, wants it free; empty if none"},
        "urgency": {"type": "string", "enum": ["low", "medium", "high"]},
        "language": {"type": "string", "enum": ["English", "Hinglish", "Hindi", "Mixed", "Other"]},
        "next_step": {"type": "string", "description": "What the sales team should do next"},
    },
    "required": ["summary", "what_they_want", "stage", "is_real_lead", "programs", "objections", "urgency",
                 "language", "next_step"],
    "additionalProperties": False,
}

_PHONE_RX = re.compile(r"(?<!\w)\+?\d[\d\s\-()]{8,}\d(?!\w)")
_EMAIL_RX = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_LONG_ID_RX = re.compile(r"\b(?:pay|order|txn|utr)_?[A-Za-z0-9]{8,}\b", re.IGNORECASE)


def mask(text: str) -> str:
    """Remove contact details and payment IDs before anything leaves our servers."""
    text = _EMAIL_RX.sub("[email]", text or "")
    text = _LONG_ID_RX.sub("[payment id]", text)
    return _PHONE_RX.sub("[number]", text)


def chat_transcript(messages: list[dict]) -> str:
    """Oldest first; trimmed from the start if very long so the newest messages are kept."""
    lines = []
    for m in messages:
        content = (m.get("content") or "").strip()
        if not content or re.fullmatch(r"\[\w+\]", content):
            continue
        who = "Person" if m.get("direction") == "in" else "Malkansview"
        lines.append(f"{who}: {mask(content)}")
    text = "\n".join(lines)
    return text[-MAX_CHAT_CHARS:] if len(text) > MAX_CHAT_CHARS else text


def configured() -> bool:
    return bool(settings.anthropic_api_key)


def _client():
    import anthropic                     # imported lazily: only needed when summaries are on
    return anthropic.Anthropic(api_key=settings.anthropic_api_key, max_retries=2, timeout=60)


def summarize(transcript: str, client=None) -> dict:
    """One structured Claude call. Returns the note, or {"error": ...} when no note was produced."""
    client = client or _client()
    response = client.beta.messages.create(
        model=settings.ai_summary_model,
        max_tokens=4000,
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": f"<chat>\n{transcript}\n</chat>"}],
        output_config={"effort": settings.ai_summary_effort,
                       "format": {"type": "json_schema", "schema": SCHEMA}},
        # If a safety classifier declines, retry on a fallback model inside the same call
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    )
    if response.stop_reason == "refusal":
        category = getattr(getattr(response, "stop_details", None), "category", None)
        return {"error": "declined", "category": category}
    if response.stop_reason == "max_tokens":
        return {"error": "too_long"}
    text = next((b.text for b in response.content if b.type == "text"), None)
    if not text:
        return {"error": "empty"}
    note = json.loads(text)
    note["stage"] = note.get("stage") if note.get("stage") in STAGES else "just_browsing"
    return note


def _temporary(exc: Exception) -> bool:
    try:
        import anthropic
    except Exception:
        return False
    if isinstance(exc, (anthropic.RateLimitError, anthropic.APIConnectionError, anthropic.InternalServerError)):
        return True
    return isinstance(exc, anthropic.APIStatusError) and exc.status_code >= 500


def run_batch(budget: float = STEP_SECONDS, limit: int | None = None, client=None) -> dict:
    """Summarise chats with new messages, newest first, for up to `budget` seconds."""
    if not configured():
        return {"ran": False, "reason": "ANTHROPIC_API_KEY is not set"}
    started, done, failed = time.monotonic(), 0, 0
    pending = repo.ai_pending_leads(limit or settings.ai_summary_max_per_run)
    for lead in pending:
        if time.monotonic() - started > budget:
            break
        transcript = chat_transcript(repo.ai_chat_messages(lead))
        if not transcript:
            note = {"error": "no_text"}
        else:
            try:
                note = summarize(transcript, client)
            except Exception as exc:
                if _temporary(exc):               # rate limit / outage / network: retry next minute
                    log.warning("AI summaries paused (%s); will retry", type(exc).__name__)
                    return {"ran": True, "summarised": done, "failed": failed, "paused": type(exc).__name__}
                log.exception("AI summary failed for lead %s", lead["id"])
                note = {"error": type(exc).__name__}      # permanent: retried when they write again
        failed += "error" in note
        done += "error" not in note
        repo.save_ai_summary(lead["id"], note, settings.ai_summary_model, datetime.now(timezone.utc))
    return {"ran": True, "summarised": done, "failed": failed, "pending_seen": len(pending)}
