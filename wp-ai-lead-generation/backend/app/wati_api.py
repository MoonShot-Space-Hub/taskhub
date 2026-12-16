"""Fetch past chats from WATI's REST API into wati_messages (backfill).

A run is worked through in short steps (each well under Vercel's time limit) that the
dashboard calls one after another:
  listing  - page through WATI contacts; queue numbers active since the start date
  fetching - pull each queued number's messages (start date .. where the webhook took over)

WATI's docs differ between API versions and accounts, so responses are read defensively:
contacts from v1 `getContacts` (falling back to v3 `/api/ext/v3/contacts`), messages from
v1 `getMessages/{number}`. WATI allows 10 requests per 10 s, so calls are spaced out.
"""
from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timezone
from typing import Any, Callable

import httpx

from . import repo
from .config import settings
from .wati import _timestamp

log = logging.getLogger(__name__)

STEP_SECONDS = 25          # work per step; Vercel allows 120 s per call, so a slow WATI page still fits
LOCK = "wati_backfill"
LOCK_SECONDS = 150         # longer than one call can run, so an abandoned step frees the run on its own
MIN_GAP = 1.1              # seconds between WATI calls (10 per 10 s limit)
PAGE_SIZE = 100
SKIP_EVENTS = {"ticket", "ticketassigned", "ticketclosed", "note", "assignment"}


class WatiNotConfigured(RuntimeError):
    pass


def _list(data: Any, *keys: str) -> list:
    if isinstance(data, list):
        return data
    if not isinstance(data, dict):
        return []
    for k in keys:
        v = data.get(k)
        if isinstance(v, list):
            return v
        if isinstance(v, dict):                      # e.g. {"messages": {"items": [...]}}
            inner = _list(v, "items", "data", *keys)
            if inner:
                return inner
    return []


def _get(d: dict, *keys: str):
    for k in keys:
        v = d.get(k)
        if v not in (None, ""):
            return v
    return None


def _digits(value) -> str:
    return re.sub(r"\D", "", str(value or ""))


class WatiRefused(RuntimeError):
    """WATI answered 401/403/404 on every endpoint tried; the message has WATI's reply to each."""


def _reply(r: httpx.Response) -> str:
    text = " ".join((r.text or "").split())[:160]
    return f"HTTP {r.status_code}" + (f" {text}" if text else "")


class WatiClient:
    def __init__(self, base_url: str, token: str, transport: httpx.BaseTransport | None = None,
                 sleep: Callable[[float], None] = time.sleep):
        if not base_url or not token:
            raise WatiNotConfigured("Set WATI_API_URL and WATI_API_TOKEN on the API (Vercel settings)")
        token = token.strip()
        if token.lower().startswith("bearer "):
            token = token[7:].strip()
        self.base = base_url.strip().rstrip("/")
        if self.base.endswith("/api/v1"):
            self.base = self.base[: -len("/api/v1")]
        self.http = httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=20, transport=transport)
        self.sleep = sleep
        self._last = 0.0
        self._contacts_ep: str | None = None      # the endpoint that worked, so later pages go straight there
        self._messages_ep: str | None = None

    def _host(self) -> str:
        m = re.match(r"^(https?://[^/]+)", self.base)
        return m.group(1) if m else self.base

    def get(self, url: str, params: dict | None = None) -> httpx.Response:
        """GET with spacing + 429 retry. Returns the response; the caller checks the status."""
        for attempt in range(3):
            wait = MIN_GAP - (time.monotonic() - self._last)
            if wait > 0:
                self.sleep(wait)
            self._last = time.monotonic()
            r = self.http.get(url, params=params)
            if r.status_code == 429 and attempt < 2:
                self.sleep(min(float(r.headers.get("Retry-After") or 10), 15))
                continue
            return r
        return r

    def _first_working(self, candidates: list[tuple[str, str, dict]], remember: str) -> Any:
        """Try endpoints in order; 401/403/404 moves to the next. If none work, say what WATI replied to each."""
        tried = []
        for label, url, params in candidates:
            r = self.get(url, params)
            if r.status_code in (401, 403, 404):
                tried.append(f"{label}: {_reply(r)}")
                continue
            r.raise_for_status()
            setattr(self, remember, label)
            return r.json()
        raise WatiRefused("WATI refused every endpoint (check the token's scopes and WATI_API_URL) - "
                          + " | ".join(tried))

    def contacts_page(self, page: int) -> list[dict]:
        """One page of contacts as {digits, name, updated}: v1, else v3 on the tenant URL, else v3 on the host."""
        v3 = {"page_size": PAGE_SIZE, "page_number": page}
        candidates = [("v1 getContacts", f"{self.base}/api/v1/getContacts", {"pageSize": PAGE_SIZE, "pageNumber": page}),
                      ("v3 contacts", f"{self.base}/api/ext/v3/contacts", v3),
                      ("v3 contacts (host)", f"{self._host()}/api/ext/v3/contacts", v3)]
        if self._contacts_ep:
            candidates = [c for c in candidates if c[0] == self._contacts_ep]
        data = self._first_working(candidates, "_contacts_ep")
        items = _list(data, "contact_list", "contacts", "items", "data", "result")
        out = []
        for c in items:
            if not isinstance(c, dict):
                continue
            digits = _digits(_get(c, "wAid", "wAId", "waId", "wa_id", "whatsappNumber", "phone"))
            if 10 <= len(digits) <= 15:
                updated = _get(c, "lastUpdated", "last_updated", "lastMessageTime", "created")
                out.append({"digits": digits, "name": _get(c, "fullName", "name", "display_name", "firstName"),
                            "updated": _timestamp(updated) if updated else None})
        return out

    def messages(self, digits: str, since: datetime, until: datetime, page: int) -> tuple[list[dict], bool]:
        """One page of messages for a number; returns (messages, has_more)."""
        frm = since.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        to = until.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        v3 = {"page_size": PAGE_SIZE, "page_number": page}
        candidates = [("v1 getMessages", f"{self.base}/api/v1/getMessages/{digits}",
                       {"pageSize": PAGE_SIZE, "pageNumber": page, "from": frm, "to": to}),
                      ("v3 messages", f"{self.base}/api/ext/v3/conversations/{digits}/messages", v3),
                      ("v3 messages (host)", f"{self._host()}/api/ext/v3/conversations/{digits}/messages", v3)]
        if self._messages_ep:
            candidates = [c for c in candidates if c[0] == self._messages_ep]
        data = self._first_working(candidates, "_messages_ep")
        items = _list(data, "messages", "items", "message_list", "data")
        link = data.get("link") if isinstance(data, dict) else None
        if isinstance(link, dict):
            has_more = bool(link.get("nextPage")) and len(items) > 0
        else:                                   # v3: no link object, a full page means there may be more
            has_more = len(items) >= PAGE_SIZE
        return items, has_more


def message_row(item: dict, digits: str) -> dict | None:
    """A WATI history message -> wati_messages row (same shape as the webhook's)."""
    if not isinstance(item, dict):
        return None
    event = str(_get(item, "eventType", "event_type") or "message")
    if event.lower() in SKIP_EVENTS:
        return None
    msg_type = str(_get(item, "type", "messageType") or "text")[:40]
    content = _get(item, "text", "finalText", "body", "caption")
    if isinstance(content, dict):
        content = _get(content, "body", "text")
    if content is None and isinstance(item.get("data"), dict):
        content = _get(item["data"], "caption", "text", "body")
    if content is None and msg_type == "text":
        return None                                  # system rows without a message
    wid = _get(item, "id", "whatsappMessageId", "messageId")
    owner = item.get("owner")
    return {
        "wati_id": f"backfill:{wid}" if wid else None,
        "event_type": f"backfill:{event}"[:60],
        "wa_digits": digits,
        "phone10": digits[-10:],
        "direction": "out" if owner is True else "in",
        "msg_type": msg_type,
        "content": str(content)[:4000] if content is not None else None,
        "sender_name": None,
        "created_at": _timestamp(_get(item, "created", "timestamp", "createdAt")),
        "raw": item,
    }


def run_step(run_id: int, client: WatiClient | None = None, budget: float = STEP_SECONDS) -> dict:
    """Do up to `budget` seconds of work on a run and return its state."""
    run = repo.backfill_run(run_id)
    if run is None:
        raise LookupError("No such run")
    if run["status"] not in ("listing", "fetching"):
        return run
    # One step at a time per run: a retried call must not overlap one that is still running
    if not repo.acquire_job_lock(LOCK, seconds=LOCK_SECONDS):
        run["busy"] = True
        return run
    try:
        return _run_step_locked(run_id, run, client, budget)
    finally:
        repo.release_job_lock(LOCK)


def _newest_first(items: list[dict]) -> bool:
    times = [_timestamp(_get(i, "created", "timestamp", "createdAt")) for i in items
             if isinstance(i, dict) and _get(i, "created", "timestamp", "createdAt")]
    return len(times) >= 2 and times[0] > times[-1]


def _run_step_locked(run_id: int, run: dict, client: WatiClient | None, budget: float) -> dict:
    client = client or WatiClient(settings.wati_api_url, settings.wati_api_token)
    started = time.monotonic()
    if run.get("last_error"):
        repo.backfill_update(run_id, last_error=None)     # retrying after an error
    try:
        while time.monotonic() - started < budget:
            if run["status"] == "listing":
                page = run["contact_page"] + 1
                contacts = client.contacts_page(page)
                recent = [c for c in contacts if c["updated"] is None or c["updated"] >= run["since"]]
                added = repo.backfill_queue(run_id, recent)
                done_listing = len(contacts) < PAGE_SIZE
                repo.backfill_update(run_id, contact_page=page, contacts_seen=run["contacts_seen"] + len(contacts),
                                     numbers_found=run["numbers_found"] + added,
                                     status="fetching" if done_listing else "listing")
            else:
                nxt = repo.backfill_next_number(run_id)
                if nxt is None:
                    repo.backfill_update(run_id, status="done")
                else:
                    saved, page, finished = 0, 1, True
                    while True:
                        items, more = client.messages(nxt["wa_digits"], run["since"], run["until"], page)
                        rows = [r for r in (message_row(i, nxt["wa_digits"]) for i in items)
                                if r and run["since"] <= r["created_at"] < run["until"]]
                        saved += repo.save_wati_messages(rows)
                        # Newest-first history (v3 has no date filter): once a page reaches back
                        # before the start date, older pages can't contain anything we need.
                        oldest = _timestamp(_get(items[-1], "created", "timestamp", "createdAt")) \
                            if items and isinstance(items[-1], dict) else None
                        if not more or page >= 20 or (_newest_first(items) and oldest and oldest < run["since"]):
                            break
                        if time.monotonic() - started >= budget:
                            finished = False          # out of time: this number is redone next step
                            break                     # (messages already saved are skipped then)
                        page += 1
                    if not finished:
                        break
                    repo.backfill_number_done(run_id, nxt["wa_digits"], saved)
                    repo.backfill_update(run_id, numbers_done=run["numbers_done"] + 1,
                                         messages_saved=run["messages_saved"] + saved)
            run = repo.backfill_run(run_id)
            if run["status"] == "done":
                break
    except Exception as e:                       # keep the run resumable; show the reason
        log.exception("WATI backfill step failed")
        repo.backfill_update(run_id, last_error=str(e)[:500])
        run = repo.backfill_run(run_id)
    return run
