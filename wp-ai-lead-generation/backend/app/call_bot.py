"""WhatsApp call-booking bot.

When someone asks for a call ("call me", "book a call", "baat karni hai"...), our API replies
through WATI and collects: full name -> what the call is about -> for new-course calls: program,
what they do (student / working / business + job or studies) and trading experience -> day
(tomorrow onwards, never today) -> time. The booking lands on the Calls page; the customer never
chooses a team member - the team assigns one there.

Safety:
  * CALL_BOT_MODE: "off" (default), "test" (only CALL_BOT_TEST_NUMBERS), "on" (everyone).
  * It never starts if a team member replied to that person in the last 30 minutes, if they
    already have a bot booking from the last 24 hours, or if a booking chat is already running.
  * "STOP" / "cancel" ends it at any point. A reply that doesn't fit a button step is asked once
    more; after that the bot steps back and the message is left for the team.
  * A booking chat with no reply for 30 minutes is closed.
Sending uses WATI's v3 API (needs a token allowed to send: conversationsv3:write).
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import httpx

from . import repo
from .config import settings

log = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))
SESSION_TIMEOUT = timedelta(minutes=30)
HUMAN_QUIET = timedelta(minutes=30)
REBOOK_AFTER = timedelta(hours=24)

# --- What the bot says (approved wording; WhatsApp buttons are max 20 characters) -------------
ASK_NAME = "Sure! 😊 We'll arrange a call with our team. May I have your *full name*?"
ASK_TOPIC = "Thanks, {name}! What is the call about?"
TOPICS = ["New course / program", "Help with my course", "Payment or refund"]
ASK_PROGRAM = "Which program are you interested in?"
PROGRAMS = ["ABCT with AI", "Trading Plan 2027", "Other / not sure"]
ASK_OCCUPATION = ("Two quick questions so the right person calls you 🙂\n\n"
                  "What do you currently do? (or type it, e.g. retired, homemaker)")
OCCUPATIONS = ["Student", "Working professional", "Business owner"]
ASK_WORK = "Nice! What is your job or business? (e.g. IT engineer, teacher, shop owner)"
ASK_STUDY = "Nice! What are you studying? (e.g. B.Com, engineering, CA)"
ASK_EXPERIENCE = "How much trading / investing experience do you have?"
EXPERIENCE = ["New to trading", "Less than 1 year", "1 year or more"]
ASK_DAY = "Which day suits you? (calls are booked from tomorrow onwards)"
DAYS_AHEAD = 3                      # buttons: tomorrow + the next 2 days (never today)
ASK_TIME = "What time suits you?"
TIMES = ["Morning (10-1)", "Afternoon (1-5)", "Evening (5-8)"]
DONE = ("Done ✅ Your call request is booked for *{day}, {time}*. "
        "A member of our team will call you on this number. Reply STOP to cancel.")
ALREADY_BOOKED = ("You already have a call request booked{when} ✅ Our team will call you on this number. "
                  "If you need a different time, just reply here and our team will help. 🙏")
PICK_A_BUTTON ="Please tap one of the options below 👇"
CANCELLED = "No problem – your call request is cancelled. You can message us any time. 🙏"

CALL_REQUEST_RX = re.compile(
    r"\b(?:call me|call back|callback|call karo|call kro|call kijiye|call kariye|call chahiye|call book|book (?:a )?call"
    r"|schedule (?:a )?call|arrange (?:a )?call|(?:need|want) (?:a )?call|give (?:me )?a call|pls call|please call"
    r"|talk to (?:someone|your team|a counsell?or|counsell?or|an expert)|speak to (?:someone|your team|a counsell?or)"
    r"|baat (?:karni|krni|karna|krna|karwa)|counsell?or se (?:baat|connect))\b", re.IGNORECASE)
STOP_RX = re.compile(r"^\s*(?:stop|cancel|no thanks|not now|band karo|nahi chahiye|nhi chahiye)\s*[.!]*\s*$", re.IGNORECASE)


# --- Conversation engine (pure: no network, no database) --------------------------------------
@dataclass
class Reply:
    text: str
    buttons: list[str] = field(default_factory=list)


@dataclass
class Turn:
    step: str                       # next step, or "done" / "cancelled" / "abandoned"
    answers: dict
    retries: int
    replies: list[Reply]
    booking: dict | None = None     # filled when the booking is complete


def _match(text: str, options: list[str]) -> str | None:
    t = re.sub(r"\s+", " ", (text or "").strip().lower())
    if not t:
        return None
    if t.isdigit() and 1 <= int(t) <= len(options):           # "2" -> second option
        return options[int(t) - 1]
    for opt in options:
        o = opt.lower()
        if t == o or t.startswith(o) or o.startswith(t) and len(t) >= 4:
            return opt
    return None


def _clean_name(text: str) -> str | None:
    name = re.sub(r"(?i)^(?:my name is|mera naam|i am|i'm|name)\s*[:\-]?\s*", "", (text or "").strip())
    name = re.sub(r"\s+", " ", name).strip(" .")
    if not (2 <= len(name) <= 60) or not re.search(r"[A-Za-zऀ-ॿ]", name) or re.search(r"\d{4,}", name):
        return None
    return name.title() if name.islower() or name.isupper() else name


def day_options(now: datetime) -> list[list[str]]:
    """[[button, ISO date], ...] for tomorrow and the following days - never today (IST)."""
    today = now.astimezone(IST).date()
    out = []
    for offset in range(1, DAYS_AHEAD + 1):
        d = today + timedelta(days=offset)
        label = f"Tomorrow, {d.day} {d:%b}" if offset == 1 else f"{d:%a}, {d.day} {d:%b}"
        out.append([label, d.isoformat()])
    return out


def _ask_day(answers: dict, now: datetime) -> Reply:
    answers["_days"] = day_options(now)
    return Reply(ASK_DAY, [label for label, _ in answers["_days"]])


def _pick_day(text: str, offered: list[list[str]]) -> list[str] | None:
    t = (text or "").strip().lower()
    if re.fullmatch(r"day after(?: tomorrow)?|parso", t) and len(offered) > 1:
        return offered[1]
    if re.fullmatch(r"kal|tmrw|tomorow|tommorow|tommorrow", t):
        return offered[0]
    choice = _match(text, [label for label, _ in offered])
    return next((o for o in offered if o[0] == choice), None)


def _free_text(text: str) -> str | None:
    t = re.sub(r"\s+", " ", (text or "").strip())
    if not (2 <= len(t) <= 80) or not re.search(r"[A-Za-zऀ-ॿ]", t) or "?" in t:   # a question isn't an answer
        return None
    return t


def segment(b: dict) -> str:
    """One line describing who the lead is, e.g. 'Working professional (IT engineer) · New to trading'."""
    who = b.get("occupation") or ""
    if b.get("work"):
        who += f" ({b['work']})"
    return " · ".join(x for x in (who, b.get("experience")) if x)


def already_booked_text(answers: dict) -> str:
    day = (answers.get("day") or "").split(" (")[0]
    when = ", ".join(x for x in (day, answers.get("time")) if x)
    return ALREADY_BOOKED.format(when=f" for *{when}*" if when else "")


def start() -> Turn:
    return Turn(step="name", answers={}, retries=0, replies=[Reply(ASK_NAME)])


def advance(step: str, answers: dict, retries: int, text: str, now: datetime) -> Turn:
    """One customer message -> the next step and what to send back."""
    answers = dict(answers)
    if STOP_RX.match(text or ""):
        return Turn("cancelled", answers, retries, [Reply(CANCELLED)])

    def again(question: str, options: list[str]) -> Turn:
        if retries >= 1:                     # second miss: step back, leave it to the team
            return Turn("abandoned", answers, retries + 1, [])
        return Turn(step, answers, retries + 1, [Reply(f"{PICK_A_BUTTON}\n\n{question}", options)])

    if step == "name":
        name = _clean_name(text)
        if not name:
            if retries >= 1:
                return Turn("abandoned", answers, retries + 1, [])
            return Turn("name", answers, retries + 1, [Reply("Please type your *full name* (for example: Rahul Sharma).")])
        answers["name"] = name
        return Turn("topic", answers, 0, [Reply(ASK_TOPIC.format(name=name.split(" ")[0]), TOPICS)])

    if step == "topic":
        choice = _match(text, TOPICS)
        if not choice:
            return again(ASK_TOPIC.format(name=answers.get("name", "").split(" ")[0]), TOPICS)
        answers["topic"] = choice
        if choice == TOPICS[0]:
            return Turn("program", answers, 0, [Reply(ASK_PROGRAM, PROGRAMS)])
        return Turn("day", answers, 0, [_ask_day(answers, now)])

    if step == "program":
        choice = _match(text, PROGRAMS)
        if not choice:
            return again(ASK_PROGRAM, PROGRAMS)
        answers["program"] = choice
        return Turn("occupation", answers, 0, [Reply(ASK_OCCUPATION, OCCUPATIONS)])

    # New-course leads only: who they are, so the team can sort and prioritise leads
    if step == "occupation":
        choice = _match(text, OCCUPATIONS) or _free_text(text)
        if not choice:
            return again(ASK_OCCUPATION, OCCUPATIONS)
        answers["occupation"] = choice if choice in OCCUPATIONS else choice[:1].upper() + choice[1:]
        return Turn("work", answers, 0, [Reply(ASK_STUDY if choice == "Student" else ASK_WORK)])

    if step == "work":
        work = _free_text(text)
        if not work:
            if retries >= 1:                 # optional: don't lose the booking over it
                return Turn("experience", answers, 0, [Reply(ASK_EXPERIENCE, EXPERIENCE)])
            return Turn("work", answers, retries + 1,
                        [Reply(ASK_STUDY if answers.get("occupation") == "Student" else ASK_WORK)])
        if not re.fullmatch(r"(?i)skip|no|na|n/a|-", work):
            answers["work"] = work
        return Turn("experience", answers, 0, [Reply(ASK_EXPERIENCE, EXPERIENCE)])

    if step == "experience":
        choice = _match(text, EXPERIENCE)
        if not choice:
            return again(ASK_EXPERIENCE, EXPERIENCE)
        answers["experience"] = choice
        return Turn("day", answers, 0, [_ask_day(answers, now)])

    if step == "day":
        offered = answers.get("_days") or day_options(now)
        picked = _pick_day(text, offered)
        if not picked:
            answers["_days"] = offered
            return again(ASK_DAY, [label for label, _ in offered])
        label, iso = picked
        d = datetime.fromisoformat(iso).date()
        short = "Tomorrow" if label.startswith("Tomorrow") else f"{d:%a} {d.day} {d:%b}"
        answers.pop("_days", None)
        answers["day"] = f"{short} ({d:%a} {d.day} {d:%b})" if short == "Tomorrow" else short
        answers["call_date"] = iso
        return Turn("time", answers, 0, [Reply(ASK_TIME, TIMES)])

    if step == "time":
        choice = _match(text, TIMES)
        if not choice:
            return again(ASK_TIME, TIMES)
        answers["time"] = choice
        day_short = answers["day"].split(" (")[0]
        booking = {**answers, "booked_at": now.isoformat()}
        if segment(booking):
            booking["segment"] = segment(booking)
        return Turn("done", answers, 0, [Reply(DONE.format(day=day_short, time=choice))], booking)

    return Turn("abandoned", answers, retries, [])


def booking_summary(b: dict) -> tuple[str, str, str]:
    """(team, reason, preferred_time) for the Calls page."""
    topic = b.get("topic", "")
    team = "Sales" if topic == TOPICS[0] else "Support"
    reason = topic + (f" – {b['program']}" if b.get("program") else "") + " (booked on WhatsApp)"
    if segment(b):
        reason += f" | {segment(b)}"
    return team, reason, f"{b.get('day', '')}, {b.get('time', '')}".strip(", ")


# --- Sending through WATI ---------------------------------------------------------------------
class SendError(RuntimeError):
    pass


class WatiSender:
    def __init__(self, base_url: str, token: str, transport: httpx.BaseTransport | None = None):
        token = (token or "").strip()
        if token.lower().startswith("bearer "):
            token = token[7:].strip()
        if not base_url or not token:
            raise SendError("Set WATI_API_URL and WATI_SEND_TOKEN (a WATI token allowed to send messages)")
        self.base = base_url.strip().rstrip("/")
        if self.base.endswith("/api/v1"):
            self.base = self.base[: -len("/api/v1")]
        m = re.match(r"^(https?://[^/]+)", self.base)
        self.host = m.group(1) if m else self.base
        self.http = httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=15, transport=transport)
        self._root: str | None = None

    def _post(self, path: str, body: dict) -> dict:
        roots = [self._root] if self._root else [self.base, self.host]
        tried = []
        for root in roots:
            r = self.http.post(f"{root}{path}", json=body)
            if r.status_code in (401, 403, 404):
                tried.append(f"{root}: HTTP {r.status_code} {' '.join(r.text.split())[:120]}")
                continue
            if r.status_code >= 400:
                raise SendError(f"WATI refused the message (HTTP {r.status_code}): {' '.join(r.text.split())[:160]}")
            self._root = root
            return r.json() if r.content else {}
        raise SendError("WATI refused sending (check the token can send: conversationsv3:write) - " + " | ".join(tried))

    def _send_v1(self, digits: str, reply: Reply) -> None:
        """WATI's classic API (tenant URL + /api/v1). The full-access token on WATI's "API Docs" page
        works here; the newer v3 API calls that token invalid."""
        if reply.buttons:
            r = self.http.post(f"{self.base}/api/v1/sendInteractiveButtonsMessage", params={"whatsappNumber": digits},
                               json={"body": reply.text[:1024], "buttons": [{"text": b[:20]} for b in reply.buttons[:3]]})
        else:
            r = self.http.post(f"{self.base}/api/v1/sendSessionMessage/{digits}", params={"messageText": reply.text})
        data = r.json() if r.content and r.headers.get("content-type", "").startswith("application/json") else {}
        if r.status_code >= 400 or data.get("result") is False:
            raise SendError(f"WATI v1 refused the message (HTTP {r.status_code}): {' '.join(r.text.split())[:160]}")

    def send(self, digits: str, reply: Reply) -> None:
        if self._root == "v1":
            return self._send_v1(digits, reply)
        try:
            if reply.buttons:
                self._post("/api/ext/v3/conversations/messages/interactive", {
                    "target": digits, "type": "buttons",
                    "button_message": {"body": reply.text[:1024], "buttons": [{"text": b[:20]} for b in reply.buttons[:3]]},
                })
            else:
                self._post("/api/ext/v3/conversations/messages/text", {"target": digits, "text": reply.text})
        except SendError as v3_error:
            if self._root:                     # v3 worked before: a real refusal, not a token problem
                raise
            try:
                self._send_v1(digits, reply)
            except SendError as v1_error:
                raise SendError(f"{v3_error} | {v1_error}") from None
            self._root = "v1"


# --- Glue: webhook -> engine -> WATI + database -------------------------------------------------
def enabled_for(phone10: str) -> bool:
    mode = (settings.call_bot_mode or "off").lower()
    if mode == "on":
        return True
    return mode == "test" and phone10 in settings.call_bot_test_numbers


def handle_inbound(row: dict, sender: WatiSender | None = None, now: datetime | None = None) -> dict:
    """Called for every incoming WhatsApp message. Never raises (the webhook must answer WATI)."""
    try:
        return _handle(row, sender, now or datetime.now(timezone.utc))
    except Exception as exc:
        log.exception("Call-booking bot failed for %s", row.get("phone10"))
        return {"bot": "error", "error": type(exc).__name__}


def _handle(row: dict, sender: WatiSender | None, now: datetime) -> dict:
    if row.get("direction") != "in" or not enabled_for(row["phone10"]):
        return {"bot": "off"}
    text = (row.get("content") or "").strip()
    session = repo.booking_active(row["phone10"])
    if session and now - session["updated_at"] > SESSION_TIMEOUT:
        repo.booking_update(session["id"], status="expired")
        session = None

    is_new = session is None
    if is_new:
        if not text or not CALL_REQUEST_RX.search(text):
            return {"bot": "idle"}
        if repo.human_replied_since(row["phone10"], now - HUMAN_QUIET):
            return {"bot": "skipped", "reason": "a team member is chatting with them"}
        booked = repo.booking_recent(row["phone10"], now - REBOOK_AFTER)
        if booked is not None:
            # Don't start a second booking, but don't leave them in silence either
            sender = sender or WatiSender(settings.wati_api_url, settings.wati_send_token or settings.wati_api_token)
            sender.send(row["wa_digits"], Reply(already_booked_text(booked if isinstance(booked, dict) else {})))
            return {"bot": "skipped", "reason": "already booked in the last 24 hours", "sent": 1}
        turn = start()
        session = repo.booking_create(row["phone10"], row["wa_digits"])
    else:
        turn = advance(session["step"], session["answers"], session["retries"], text, now)

    sender = sender or WatiSender(settings.wati_api_url, settings.wati_send_token or settings.wati_api_token)
    try:
        for reply in turn.replies:
            sender.send(row["wa_digits"], reply)
    except Exception:
        # Our first message never reached them: close the chat so it isn't left stuck as "active"
        # (a later "call me" starts fresh). Mid-chat, the step is simply not advanced.
        if is_new:
            repo.booking_update(session["id"], status="abandoned")
        raise

    status = {"done": "done", "cancelled": "cancelled", "abandoned": "abandoned"}.get(turn.step, "active")
    call_id = None
    if turn.booking:
        team, reason, when = booking_summary(turn.booking)
        call_id = repo.booking_to_call(row["phone10"], turn.booking.get("name"), team, reason, when,
                                       turn.booking, f"flow:{session['id']}", now)
    repo.booking_update(session["id"], status=status, step=turn.step, answers=turn.answers,
                        retries=turn.retries, call_id=call_id)
    return {"bot": status, "step": turn.step, "sent": len(turn.replies), "call_id": call_id}
