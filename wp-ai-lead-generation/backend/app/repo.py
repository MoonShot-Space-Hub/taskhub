"""All SQL lives here. Every value goes through query parameters - never string-formatted."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Iterator

from psycopg.types.json import Jsonb

from .db import connection

EFFECTIVE_TEMP = "coalesce(l.manual_temperature, l.temperature)"

LEAD_COLUMNS = f"""
  l.id, l.phone, l.phone10, l.wa_id, l.name, l.email, l.city, l.course_interest, l.program_code,
  l.detected_programs, l.source, l.source_detail, l.is_student, l.student_courses, l.status,
  {EFFECTIVE_TEMP} as temperature, l.temperature as model_temperature, l.manual_temperature,
  l.score, l.intent, l.bot_temperature, l.message_count, l.last_message_at, l.notes, l.assigned_to,
  l.buy_probability, l.team_label, l.team_label_by, l.ai_summary, l.ai_summary_at,
  l.scored_at, l.created_at, l.updated_at
"""

SORTS = {
    "score": "l.score desc nulls last, l.last_message_at desc nulls last",
    "recent": "l.last_message_at desc nulls last, l.created_at desc",
    "recent_oldest": "l.last_message_at asc nulls last, l.created_at asc",
    "newest": "l.created_at desc",
    "oldest": "l.created_at asc",
    "name": "l.name asc nulls last",
}

# Dates in the dashboard are Indian dates: a lead "added on 16 Nov" means 16 Nov in IST
IST_DAY = "(l.created_at at time zone 'Asia/Kolkata')::date"

# Chats from existing customers (paid / registered / asking for help) are not new leads
CUSTOMER_INTENTS = "('support', 'refund', 'complaint')"
NOT_CUSTOMER_CHAT = f"coalesce(l.intent, 'other') not in {CUSTOMER_INTENTS}"


@dataclass
class LeadFilters:
    search: str | None = None
    temperature: str | None = None    # hot | warm | cold | unscored
    status: str | None = None
    source: str | None = None
    intent: str | None = None
    student: str | None = None        # yes | no
    kind: str | None = None           # prospect (real new lead) | customer (paid / support chat)
    program: str | None = None
    date_from: date | None = None     # date added (IST), inclusive
    date_to: date | None = None       # date added (IST), inclusive

    def where(self) -> tuple[str, list[Any]]:
        clauses, params = ["true"], []
        if self.search:
            term = f"%{self.search.strip()}%"
            digits = "".join(ch for ch in self.search if ch.isdigit())
            clauses.append("(l.name ilike %s or l.email ilike %s or l.course_interest ilike %s"
                           + (" or l.phone10 like %s" if digits else "") + ")")
            params += [term, term, term] + ([f"%{digits}%"] if digits else [])
        if self.temperature == "unscored":
            clauses.append(f"{EFFECTIVE_TEMP} is null")
        elif self.temperature:
            clauses.append(f"{EFFECTIVE_TEMP} = %s")
            params.append(self.temperature)
        for col, value in (("status", self.status), ("source", self.source), ("intent", self.intent)):
            if value:
                clauses.append(f"l.{col} = %s")
                params.append(value)
        if self.student in ("yes", "no"):
            clauses.append("l.is_student = %s")
            params.append(self.student == "yes")
        if self.kind == "prospect":          # a real new lead: not a student, not a customer chat
            clauses.append(f"l.is_student is not true and {NOT_CUSTOMER_CHAT}")
        elif self.kind == "customer":        # paid / registered / support chat, not on the student list
            clauses.append(f"l.is_student is not true and not {NOT_CUSTOMER_CHAT}")
        if self.program:
            clauses.append("(l.program_code = %s or %s = any(l.detected_programs))")
            params += [self.program, self.program]
        if self.date_from:
            clauses.append(f"{IST_DAY} >= %s")
            params.append(self.date_from)
        if self.date_to:
            clauses.append(f"{IST_DAY} <= %s")
            params.append(self.date_to)
        return " and ".join(clauses), params


def dashboard_stats() -> dict:
    with connection() as conn:
        return conn.execute("select public.lead_dashboard_stats() as s").fetchone()["s"]


def list_leads(f: LeadFilters, page: int, page_size: int, sort: str) -> tuple[list[dict], int]:
    where, params = f.where()
    order = SORTS.get(sort, SORTS["score"])
    with connection() as conn:
        total = conn.execute(f"select count(*) as n from public.leads l where {where}", params).fetchone()["n"]
        rows = conn.execute(
            f"select {LEAD_COLUMNS} from public.leads l where {where} order by {order} limit %s offset %s",
            params + [page_size, (page - 1) * page_size]).fetchall()
    return rows, total


def iter_leads(f: LeadFilters, sort: str = "score") -> Iterator[dict]:
    where, params = f.where()
    with connection() as conn:
        with conn.cursor(name="lead_export") as cur:   # server-side cursor: no full table in memory
            cur.itersize = 1000
            cur.execute(f"select {LEAD_COLUMNS}, l.score_reasons from public.leads l where {where} "
                        f"order by {SORTS.get(sort, SORTS['score'])}", params)
            yield from cur


def get_lead(lead_id: int) -> dict | None:
    with connection() as conn:
        lead = conn.execute(f"select {LEAD_COLUMNS}, l.score_reasons, l.score_model from public.leads l where l.id = %s",
                            [lead_id]).fetchone()
        if not lead:
            return None
        lead["messages"] = conn.execute(
            """select direction, msg_type, content, created_at from (
                 select direction, msg_type, content, created_at from public.mkv_messages where wa_id = %(wa)s
                 union all
                 select w.direction, w.msg_type, w.content, w.created_at from public.wati_messages w
                 where w.phone10 = %(p10)s and not exists (
                   select 1 from public.mkv_messages k
                   where k.wa_id = %(wa)s and k.direction = w.direction and k.msg_type = w.msg_type
                     and (w.msg_type <> 'text' or coalesce(k.content, '') = coalesce(w.content, ''))
                     and k.created_at between w.created_at - interval '2 minutes' and w.created_at + interval '2 minutes')
               ) m order by created_at desc limit 300""", {"wa": lead["wa_id"], "p10": lead["phone10"]}).fetchall()
        lead["messages"].reverse()
        lead["requests"] = conn.execute(
            """select type, request_type, question, free_time, budget, capital, interest, callback_status, created_at
               from public.mkv_requests where public.lead_phone10(wa_id) = %s order by created_at desc limit 20""",
            [lead["phone10"]]).fetchall()
    return lead


EDITABLE = {"status", "manual_temperature", "team_label", "notes", "assigned_to", "name", "email", "city",
            "course_interest"}


def update_lead(lead_id: int, changes: dict[str, Any], user: str | None = None) -> dict | None:
    changes = {k: v for k, v in changes.items() if k in EDITABLE}
    if not changes:
        return get_lead(lead_id)
    if "team_label" in changes:                 # who said "real lead / not a lead", and when
        changes["team_label_by"] = user if changes["team_label"] else None
        changes["team_label_at"] = datetime.now(timezone.utc) if changes["team_label"] else None
    sets = ", ".join(f"{k} = %s" for k in changes)
    with connection() as conn:
        n = conn.execute(f"update public.leads set {sets}, updated_at = now() where id = %s",
                         list(changes.values()) + [lead_id]).rowcount
        if "course_interest" in changes:
            conn.execute("update public.leads set program_code = coalesce(public.program_code_for(course_interest), program_code) "
                         "where id = %s", [lead_id])
    return get_lead(lead_id) if n else None


def import_rows(rows: list[dict], file_name: str, imported_by: str, dry_run: bool) -> dict:
    with connection() as conn:
        return conn.execute("select public.leads_import(%s, %s, %s, %s) as r",
                            [Jsonb(rows), file_name, imported_by, dry_run]).fetchone()["r"]


def import_history(limit: int = 20, kind: str | None = None) -> list[dict]:
    with connection() as conn:
        if kind:
            return conn.execute("select * from public.lead_imports where kind = %s order by created_at desc limit %s",
                                [kind, limit]).fetchall()
        return conn.execute("select * from public.lead_imports order by created_at desc limit %s", [limit]).fetchall()


# --- Existing users (students) -------------------------------------------------

def students_list(search: str | None, program: str | None, sort: str, page: int, page_size: int) -> dict:
    with connection() as conn:
        return conn.execute("select public.students_list(%s, %s, %s, %s, %s) as r",
                            [search, program, sort, page_size, (page - 1) * page_size]).fetchone()["r"]


def student_detail(student_id: int) -> dict | None:
    with connection() as conn:
        return conn.execute("select public.student_detail(%s) as r", [student_id]).fetchone()["r"]


def students_import(rows: list[dict], file_name: str, imported_by: str, dry_run: bool) -> dict:
    with connection() as conn:
        return conn.execute("select public.students_import(%s, %s, %s, %s) as r",
                            [Jsonb(rows), file_name, imported_by, dry_run]).fetchone()["r"]


def refresh_leads() -> dict:
    with connection() as conn:
        return conn.execute("select public.leads_refresh() as r").fetchone()["r"]


SCORING_SQL = """
select l.id, l.is_student, l.status, l.manual_temperature, l.team_label, l.bot_temperature, l.course_interest,
       l.ai_summary ->> 'stage' as ai_stage,
       l.message_count, l.last_message_at, u.lead_status as bot_lead_status, u.capital as bot_capital,
       coalesce(m.texts, '{}') as texts, coalesce(m.inbound, 0) as inbound,
       coalesce(r.callbacks, 0) as callbacks
from public.leads l
left join public.mkv_users u on u.wa_id = l.wa_id
left join lateral (
  -- Image captions and document names count too ("Receipt pay_... (Paid).pdf", "We have paid Rs 499")
  select array_agg(content order by created_at)
           filter (where content is not null and content !~ '^\\[\\w+\\]$' and content !~* '^https?://\\S+$') as texts,
         count(*) as inbound
  from (
    select msg_type, content, created_at from public.mkv_messages where wa_id = l.wa_id and direction = 'in'
    union all
    select w.msg_type, w.content, w.created_at from public.wati_messages w
    where w.phone10 = l.phone10 and w.direction = 'in' and not exists (
      -- n8n already saved this message: count it once
      select 1 from public.mkv_messages k
      where k.wa_id = l.wa_id and k.direction = 'in' and k.msg_type = w.msg_type
        and (w.msg_type <> 'text' or coalesce(k.content, '') = coalesce(w.content, ''))
        and k.created_at between w.created_at - interval '2 minutes' and w.created_at + interval '2 minutes')
  ) d
) m on true
left join (
  select public.lead_phone10(wa_id) as p10, count(*) filter (where type = 'callback') as callbacks
  from public.mkv_requests group by 1
) r on r.p10 = l.phone10
"""


def scoring_inputs() -> list[dict]:
    with connection() as conn:
        return conn.execute(SCORING_SQL).fetchall()


def apply_scores(scores: list[dict]) -> int:
    total = 0
    with connection() as conn:
        for i in range(0, len(scores), 500):
            total += conn.execute("select public.leads_apply_scores(%s) as n",
                                  [Jsonb(scores[i:i + 500])]).fetchone()["n"]
    return total


def save_wati_message(row: dict, raw: dict) -> bool:
    """Store one WATI message. Returns False if WATI already sent it (retry)."""
    with connection() as conn:
        return conn.execute(
            """insert into public.wati_messages (wati_id, event_type, wa_digits, phone10, direction, msg_type,
                                                 content, sender_name, created_at, raw)
               values (%(wati_id)s, %(event_type)s, %(wa_digits)s, %(phone10)s, %(direction)s, %(msg_type)s,
                       %(content)s, %(sender_name)s, %(created_at)s, %(raw)s)
               on conflict (wati_id) do nothing""", {**row, "raw": Jsonb(raw)}).rowcount == 1


def save_wati_messages(rows: list[dict]) -> int:
    """Store messages fetched from WATI's history; ones already stored are skipped."""
    if not rows:
        return 0
    saved = 0
    with connection() as conn:
        for row in rows:
            saved += conn.execute(
                """insert into public.wati_messages (wati_id, event_type, wa_digits, phone10, direction, msg_type,
                                                     content, sender_name, created_at, raw)
                   values (%(wati_id)s, %(event_type)s, %(wa_digits)s, %(phone10)s, %(direction)s, %(msg_type)s,
                           %(content)s, %(sender_name)s, %(created_at)s, %(raw)s)
                   on conflict (wati_id) do nothing""", {**row, "raw": Jsonb(row["raw"])}).rowcount
    return saved


BACKFILL_FIELDS = {"status", "contact_page", "contacts_seen", "numbers_found", "numbers_done", "messages_saved",
                   "last_error"}


def backfill_start(since, started_by: str) -> dict:
    """Start a run unless one is already going. It stops where the live webhook took over."""
    with connection() as conn:
        active = conn.execute("select * from public.wati_backfill_runs where status in ('listing', 'fetching') "
                              "order by id desc limit 1").fetchone()
        if active:
            return active
        return conn.execute(
            """insert into public.wati_backfill_runs (since, until, started_by)
               values (%s, coalesce((select min(created_at) from public.wati_messages
                                     where wati_id is null or wati_id not like 'backfill:%%'), now()), %s)
               returning *""", [since, started_by]).fetchone()


def backfill_cron_secret() -> str | None:
    """Secret Supabase's backfill job sends; stored only in the database."""
    with connection() as conn:
        row = conn.execute("select value from private.job_settings where name = 'backfill_cron_secret'").fetchone()
    return row["value"] if row else None


def backfill_active_run() -> dict | None:
    with connection() as conn:
        return conn.execute("select * from public.wati_backfill_runs where status in ('listing', 'fetching') "
                            "order by id desc limit 1").fetchone()


def backfill_run(run_id: int | None = None) -> dict | None:
    with connection() as conn:
        if run_id is None:
            return conn.execute("select * from public.wati_backfill_runs order by id desc limit 1").fetchone()
        return conn.execute("select * from public.wati_backfill_runs where id = %s", [run_id]).fetchone()


def backfill_update(run_id: int, **fields) -> None:
    fields = {k: v for k, v in fields.items() if k in BACKFILL_FIELDS}
    sets = ", ".join(f"{k} = %s" for k in fields)
    with connection() as conn:
        conn.execute(f"update public.wati_backfill_runs set {sets}, updated_at = now() where id = %s",
                     list(fields.values()) + [run_id])


def backfill_cancel(run_id: int) -> None:
    with connection() as conn:
        conn.execute("update public.wati_backfill_runs set status = 'cancelled', updated_at = now() "
                     "where id = %s and status in ('listing', 'fetching')", [run_id])


def backfill_queue(run_id: int, contacts: list[dict]) -> int:
    added = 0
    with connection() as conn:
        for c in contacts:
            added += conn.execute(
                """insert into public.wati_backfill_numbers (run_id, wa_digits, name) values (%s, %s, %s)
                   on conflict do nothing""", [run_id, c["digits"], (c.get("name") or None)]).rowcount
    return added


def backfill_next_number(run_id: int) -> dict | None:
    with connection() as conn:
        # People already on the dashboard first: leads added in the run's period, then other
        # leads, then everyone else (mostly contacts who only received broadcasts).
        return conn.execute(
            """select n.wa_digits, n.name from public.wati_backfill_numbers n
               join public.wati_backfill_runs r on r.id = n.run_id
               left join public.leads l on l.phone10 = right(n.wa_digits, 10)
               where n.run_id = %s and not n.done
               order by (l.created_at >= r.since) is true desc, (l.id is not null) desc, n.wa_digits
               limit 1""", [run_id]).fetchone()


def backfill_number_done(run_id: int, wa_digits: str, messages: int) -> None:
    with connection() as conn:
        conn.execute("update public.wati_backfill_numbers set done = true, messages = %s "
                     "where run_id = %s and wa_digits = %s", [messages, run_id, wa_digits])


def score_freshness() -> dict:
    """Newest score, and whether any lead is new or has chatted since it was last scored."""
    with connection() as conn:
        return conn.execute(
            """select max(scored_at) as last,
                      coalesce(bool_or(scored_at is null or last_message_at > scored_at), false) as pending
               from public.leads""").fetchone()


def daily_counts(days: int) -> list[dict]:
    """Leads added per completed IST day (today is still running, so it is left out)."""
    with connection() as conn:
        return conn.execute(
            f"""with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
                select g.day::date as day, count(l.id) as total,
                       count(l.id) filter (where l.is_student is not true and {NOT_CUSTOMER_CHAT}) as new_leads,
                       count(l.id) filter (where l.is_student is not true and not {NOT_CUSTOMER_CHAT}) as customers,
                       count(l.id) filter (where l.is_student) as students,
                       count(l.id) filter (where coalesce(l.manual_temperature, l.temperature) = 'hot') as hot,
                       count(l.id) filter (where coalesce(l.manual_temperature, l.temperature) = 'warm') as warm,
                       count(l.id) filter (where coalesce(l.manual_temperature, l.temperature) = 'cold') as cold
                from today, generate_series(today.d - %s, today.d - 1, interval '1 day') g(day)
                left join public.leads l on {IST_DAY} = g.day::date
                group by g.day order by g.day desc""", [days]).fetchall()


def acquire_job_lock(name: str, seconds: int = 240) -> bool:
    """Lease-style lock in a table, so it works through Supabase's transaction pooler
    and across serverless instances. Expires on its own if an instance dies mid-job."""
    with connection() as conn:
        row = conn.execute(
            """insert into public.lead_job_locks (name, locked_until) values (%s, now() + make_interval(secs => %s))
               on conflict (name) do update set locked_until = excluded.locked_until
               where public.lead_job_locks.locked_until < now()
               returning name""", [name, seconds]).fetchone()
    return row is not None


def release_job_lock(name: str) -> None:
    with connection() as conn:
        conn.execute("update public.lead_job_locks set locked_until = now() where name = %s", [name])


def latest_model_version() -> str | None:
    with connection() as conn:
        row = conn.execute("select version from public.lead_models order by created_at desc limit 1").fetchone()
    return row["version"] if row else None


def load_latest_model() -> tuple[str, bytes] | None:
    with connection() as conn:
        row = conn.execute("select version, blob from public.lead_models order by created_at desc limit 1").fetchone()
    return (row["version"], bytes(row["blob"])) if row else None


def save_model(version: str, meta: dict, blob: bytes) -> None:
    with connection() as conn:
        conn.execute("insert into public.lead_models (version, meta, blob) values (%s, %s, %s) "
                     "on conflict (version) do nothing", [version, Jsonb(meta), blob])
        # keep the last 5 models for rollback, drop older ones
        conn.execute("delete from public.lead_models where id not in "
                     "(select id from public.lead_models order by created_at desc limit 5)")


def programs() -> list[dict]:
    with connection() as conn:
        return conn.execute(
            """select distinct on (program_code) program_code, program_name from public.programs
               where program_code is not null order by program_code, id""").fetchall()


# --- Calls page ------------------------------------------------------------------
OPEN_CALL = ("pending", "scheduled", "no_answer")
CALL_EDITABLE = {"status", "assigned_to", "notes", "scheduled_for"}


def refresh_calls() -> dict:
    with connection() as conn:
        return conn.execute("select public.calls_refresh() as r").fetchone()["r"]


def list_calls(view: str, team: str | None, search: str | None, limit: int, offset: int) -> dict:
    clauses, params = ["true"], []
    if view == "open":
        clauses.append("c.status in ('pending', 'scheduled', 'no_answer')")
    elif view == "done":
        clauses.append("c.status in ('done', 'not_needed')")
    if team:
        clauses.append("c.team = %s")
        params.append(team)
    if search:
        digits = "".join(ch for ch in search if ch.isdigit())
        clauses.append("(c.name ilike %s or c.reason ilike %s or c.notes ilike %s"
                       + (" or c.phone10 like %s" if digits else "") + ")")
        term = f"%{search.strip()}%"
        params += [term, term, term] + ([f"%{digits}%"] if digits else [])
    where = " and ".join(clauses)
    # To call: scheduled calls by time, then newest requests. Done: most recently handled first.
    order = ("c.scheduled_for asc nulls last, c.last_requested_at desc" if view == "open"
             else "c.updated_at desc")
    with connection() as conn:
        counts = conn.execute(
            """select count(*) filter (where status = 'pending') as pending,
                      count(*) filter (where status = 'scheduled') as scheduled,
                      count(*) filter (where status = 'no_answer') as no_answer,
                      count(*) filter (where status in ('done', 'not_needed')) as done
               from public.lead_calls""").fetchone()
        total = conn.execute(f"select count(*) as n from public.lead_calls c where {where}", params).fetchone()["n"]
        items = conn.execute(
            f"""select c.*, coalesce(l.manual_temperature, l.temperature) as temperature, l.score, l.intent,
                       l.is_student, l.phone as lead_phone, l.status as lead_status
                from public.lead_calls c left join public.leads l on l.id = c.lead_id
                where {where} order by {order} limit %s offset %s""", params + [limit, offset]).fetchall()
    return {"counts": counts, "total": total, "items": items}


def update_call(call_id: int, changes: dict[str, Any], user: str) -> dict | None:
    changes = {k: v for k, v in changes.items() if k in CALL_EDITABLE}
    sets = ", ".join(f"{k} = %s" for k in changes)
    with connection() as conn:
        row = conn.execute(
            f"""update public.lead_calls set {sets + ", " if sets else ""}updated_by = %s, updated_at = now()
                where id = %s returning *""", list(changes.values()) + [user, call_id]).fetchone()
        if row and changes.get("status") in ("done", "no_answer", "scheduled") and row["lead_id"]:
            # Talking to (or trying) someone moves a brand-new lead to "contacted"
            conn.execute("update public.leads set status = 'contacted', updated_at = now() "
                         "where id = %s and status = 'new'", [row["lead_id"]])
    return row


# --- AI chat summaries -------------------------------------------------------------
def ai_pending_leads(limit: int) -> list[dict]:
    """Chats with messages newer than their last AI summary, newest first."""
    with connection() as conn:
        return conn.execute(
            """select id, wa_id, phone10 from public.leads
               where message_count > 0 and last_message_at is not null
                 and (ai_summary_at is null or last_message_at > ai_summary_at)
               order by last_message_at desc limit %s""", [limit]).fetchall()


def ai_chat_messages(lead: dict) -> list[dict]:
    """Both directions, oldest first; a message saved by n8n and by WATI counts once."""
    with connection() as conn:
        return conn.execute(
            """select direction, msg_type, content, created_at from (
                 select direction, msg_type, content, created_at from public.mkv_messages where wa_id = %(wa)s
                 union all
                 select w.direction, w.msg_type, w.content, w.created_at from public.wati_messages w
                 where w.phone10 = %(p10)s and not exists (
                   select 1 from public.mkv_messages k
                   where k.wa_id = %(wa)s and k.direction = w.direction and k.msg_type = w.msg_type
                     and (w.msg_type <> 'text' or coalesce(k.content, '') = coalesce(w.content, ''))
                     and k.created_at between w.created_at - interval '2 minutes' and w.created_at + interval '2 minutes')
               ) m order by created_at""", {"wa": lead["wa_id"], "p10": lead["phone10"]}).fetchall()


def save_ai_summary(lead_id: int, note: dict, model: str, at) -> None:
    with connection() as conn:
        conn.execute("update public.leads set ai_summary = %s, ai_summary_at = %s, ai_model = %s where id = %s",
                     [Jsonb(note), at, model, lead_id])


# --- Team (logins and roles) -----------------------------------------------------------
def team_member_role(email: str) -> str | None:
    with connection() as conn:
        row = conn.execute("select role from public.team_members where email = %s and active",
                           [email.lower()]).fetchone()
    return row["role"] if row else None


def team_list() -> list[dict]:
    with connection() as conn:
        return conn.execute("select * from public.team_members order by active desc, role, lower(coalesce(name, email))").fetchall()


def team_upsert(email: str, name: str | None, role: str, added_by: str) -> dict:
    with connection() as conn:
        return conn.execute(
            """insert into public.team_members (email, name, role, added_by) values (%s, %s, %s, %s)
               on conflict (email) do update set name = coalesce(excluded.name, team_members.name),
                 role = excluded.role, active = true, updated_at = now()
               returning *""", [email.lower(), name, role, added_by]).fetchone()


def team_update(email: str, changes: dict) -> dict | None:
    changes = {k: v for k, v in changes.items() if k in ("name", "role", "active")}
    if not changes:
        return None
    sets = ", ".join(f"{k} = %s" for k in changes)
    with connection() as conn:
        return conn.execute(f"update public.team_members set {sets}, updated_at = now() where email = %s returning *",
                            list(changes.values()) + [email.lower()]).fetchone()


def team_ensure_login(email: str, name: str | None) -> str:
    """Create a password-less login for a team member ("created"), or unblock an existing one ("exists")."""
    with connection() as conn:
        return conn.execute("select public.team_ensure_login(%s, %s) as r", [email.lower(), name]).fetchone()["r"]


def team_set_login_blocked(email: str, blocked: bool) -> None:
    with connection() as conn:
        conn.execute("select public.team_set_login_blocked(%s, %s)", [email.lower(), blocked])


def team_logins() -> dict[str, dict]:
    with connection() as conn:
        rows = conn.execute("select * from public.team_logins()").fetchall()
    return {r["email"]: r for r in rows}


def team_mark_invited(email: str) -> None:
    with connection() as conn:
        conn.execute("update public.team_members set invited_at = now() where email = %s", [email.lower()])


# --- WhatsApp call-booking bot ---------------------------------------------------------------
BOOKING_FIELDS = {"status", "step", "answers", "retries", "call_id"}


def booking_active(phone10: str) -> dict | None:
    with connection() as conn:
        return conn.execute("select * from public.call_booking_sessions where phone10 = %s and status = 'active'",
                            [phone10]).fetchone()


def booking_create(phone10: str, wa_digits: str) -> dict:
    with connection() as conn:
        return conn.execute("insert into public.call_booking_sessions (phone10, wa_digits) values (%s, %s) returning *",
                            [phone10, wa_digits]).fetchone()


def booking_update(session_id: int, **fields) -> None:
    fields = {k: (Jsonb(v) if k == "answers" else v) for k, v in fields.items() if k in BOOKING_FIELDS}
    sets = ", ".join(f"{k} = %s" for k in fields)
    with connection() as conn:
        conn.execute(f"update public.call_booking_sessions set {sets}, updated_at = now() where id = %s",
                     list(fields.values()) + [session_id])


def booking_recent(phone10: str, since) -> dict | None:
    """The answers of this person's latest finished bot booking since `since`, or None."""
    with connection() as conn:
        row = conn.execute("select answers from public.call_booking_sessions where phone10 = %s and status = 'done' "
                           "and updated_at >= %s order by updated_at desc limit 1", [phone10, since]).fetchone()
    return (row["answers"] or {}) if row else None


def human_replied_since(phone10: str, since) -> bool:
    """A team member (WATI operator) wrote to this person recently. WATI's own chatbot also sets
    operatorName (to "Bot", with no operatorEmail) - that is not a person, so it doesn't count."""
    with connection() as conn:
        return conn.execute(
            """select exists (select 1 from public.wati_messages where phone10 = %s and direction = 'out'
                 and created_at >= %s and coalesce(raw ->> 'operatorName', '') <> ''
                 and lower(raw ->> 'operatorName') <> 'bot'
                 and coalesce(raw ->> 'operatorEmail', '') <> '') as x""",
            [phone10, since]).fetchone()["x"]


def booking_to_call(phone10: str, name: str | None, team: str, reason: str, preferred_time: str,
                    booking: dict, source: str, at) -> int:
    """Put a finished booking on the Calls page: update the person's open call, or create one."""
    with connection() as conn:
        row = conn.execute(
            """update public.lead_calls c set
                 sources = c.sources || %(src)s::text, request_count = c.request_count + 1, last_requested_at = %(at)s,
                 name = coalesce(%(name)s, c.name), team = case when c.team = 'Sales' or %(team)s = 'Sales' then 'Sales' else %(team)s end,
                 reason = %(reason)s, preferred_time = %(pref)s, booking = %(booking)s, updated_at = now()
               where c.phone10 = %(p10)s and c.status in ('pending', 'scheduled', 'no_answer') returning id""",
            {"src": source, "at": at, "name": name, "team": team, "reason": reason, "pref": preferred_time,
             "booking": Jsonb(booking), "p10": phone10}).fetchone()
        if row:
            return row["id"]
        return conn.execute(
            """insert into public.lead_calls (phone10, lead_id, name, team, reason, preferred_time,
                                              first_requested_at, last_requested_at, sources, booking)
               values (%(p10)s, (select id from public.leads where phone10 = %(p10)s), %(name)s, %(team)s, %(reason)s,
                       %(pref)s, %(at)s, %(at)s, array[%(src)s::text], %(booking)s) returning id""",
            {"src": source, "at": at, "name": name, "team": team, "reason": reason, "pref": preferred_time,
             "booking": Jsonb(booking), "p10": phone10}).fetchone()["id"]
