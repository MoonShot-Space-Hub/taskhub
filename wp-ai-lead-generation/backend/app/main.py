"""WhatsApp AI lead generation API."""
from __future__ import annotations

import asyncio
import csv
import hmac
import json
import io
import logging
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Iterator, Literal

from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, EmailStr, Field

from . import ai_summary, call_bot, db, excel, repo, scoring, wati, wati_api
from . import auth as auth_mod
from .auth import current_user, require_admin, require_super_admin
from .config import settings
from .importer import ImportFileError, parse_upload

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("leadgen")


async def _scoring_loop() -> None:
    await asyncio.sleep(5)
    while True:
        try:
            await run_in_threadpool(scoring.score_all)
        except Exception:
            log.exception("Scheduled scoring run failed")
        await asyncio.sleep(max(1, settings.score_interval_minutes) * 60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = None
    if not db.is_configured():
        log.warning("DATABASE_URL is not set - API will answer 503 for data endpoints")
    elif settings.serverless:
        log.info("Serverless mode: no timer; scoring runs from /api/cron/score and when data is stale")
    elif settings.score_interval_minutes > 0:
        db.open_pool()
        task = asyncio.create_task(_scoring_loop())
    yield
    if task:
        task.cancel()
    db.close_pool()


app = FastAPI(title="WhatsApp AI Lead Generation", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_origin_regex=settings.cors_origin_regex,
                   allow_credentials=True, allow_methods=["GET", "POST", "PATCH"],
                   allow_headers=["Authorization", "Content-Type"])


def require_db() -> None:
    if not db.is_configured():
        raise HTTPException(503, "Database is not configured (set DATABASE_URL)")


Temperature = Literal["hot", "warm", "cold", "unscored"]
Status = Literal["new", "contacted", "qualified", "converted", "lost"]


def lead_filters(search: str | None = Query(None, max_length=100), temperature: Temperature | None = None,
                 status: Status | None = None, source: Literal["whatsapp", "import", "manual"] | None = None,
                 intent: Literal["sales", "support", "refund", "complaint", "other"] | None = None,
                 student: Literal["yes", "no"] | None = None,
                 kind: Literal["prospect", "customer"] | None = None,
                 program: str | None = Query(None, max_length=40),
                 date_from: date | None = None, date_to: date | None = None) -> repo.LeadFilters:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(422, "date_from must be on or before date_to")
    return repo.LeadFilters(search=search, temperature=temperature, status=status, source=source,
                            intent=intent, student=student, kind=kind, program=program, date_from=date_from, date_to=date_to)


IST = timezone(timedelta(hours=5, minutes=30))
Sort = Literal["score", "recent", "recent_oldest", "newest", "oldest", "name"]


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "database": db.is_configured(), "serverless": settings.serverless,
            "model": scoring.model_info()["version"]}


@app.get("/api/me")
def me(user: str = Depends(current_user)) -> dict:
    return {"email": user, "role": auth_mod.role_for(user), "super_admin": auth_mod.is_super_admin(user)}


@app.get("/api/cron/score", dependencies=[Depends(require_db)])
def cron_score(authorization: str | None = Header(default=None)) -> dict:
    """Called by Vercel Cron (sends `Authorization: Bearer $CRON_SECRET`) or any scheduler."""
    if not settings.cron_secret:
        raise HTTPException(503, "CRON_SECRET is not set on the server")
    if not hmac.compare_digest(authorization or "", f"Bearer {settings.cron_secret}"):
        raise HTTPException(401, "Bad cron secret")
    result = scoring.score_all()
    try:
        trained = scoring.maybe_retrain()          # nightly: learn from new chats and outcomes
        if trained and trained.get("trained"):
            result = {**scoring.score_all(), "retrained": trained.get("version") or trained.get("trained_at")}
    except Exception:
        log.exception("Nightly retrain failed - keeping the current model")
    return result


@app.post("/api/webhooks/wati/{secret}", dependencies=[Depends(require_db)])
async def wati_webhook(secret: str, request: Request) -> dict:
    """WATI -> here for every WhatsApp message, so leads are saved even when n8n is down.
    Set it in WATI: Integrations -> Webhooks -> add https://<api>/api/webhooks/wati/<WATI_WEBHOOK_SECRET>."""
    if not settings.wati_webhook_secret:
        raise HTTPException(503, "WATI_WEBHOOK_SECRET is not set on the server")
    if not hmac.compare_digest(secret.encode(), settings.wati_webhook_secret.encode()):
        raise HTTPException(401, "Bad webhook secret")
    body = await request.body()
    if len(body) > 256_000:
        raise HTTPException(413, "Payload too large")
    try:
        payload = json.loads(body or b"{}")
    except ValueError:
        raise HTTPException(400, "Body must be JSON")
    row = wati.parse_event(payload)
    if row is None:
        return {"stored": False, "reason": "not a message event"}   # 200, so WATI does not retry
    stored = await run_in_threadpool(repo.save_wati_message, row, payload)
    result = {"stored": stored, "duplicate": not stored}
    if stored and row["direction"] == "in":
        # Call-booking bot (only for new messages, so WATI's retries never make it send twice)
        result["bot"] = (await run_in_threadpool(call_bot.handle_inbound, row)).get("bot")
    return result


class BackfillStart(BaseModel):
    since: date


@app.get("/api/wati/backfill", dependencies=[Depends(require_admin), Depends(require_db)])
def backfill_status() -> dict:
    return {"configured": bool(settings.wati_api_url and settings.wati_api_token), "run": repo.backfill_run()}


@app.post("/api/wati/backfill", dependencies=[Depends(require_db)])
def backfill_start(body: BackfillStart, user: str = Depends(require_admin)) -> dict:
    """Start fetching past chats from WATI from `since` (00:00 IST) up to where the webhook took over."""
    if not (settings.wati_api_url and settings.wati_api_token):
        raise HTTPException(400, "Set WATI_API_URL and WATI_API_TOKEN on the API first")
    today = datetime.now(IST).date()
    if body.since > today or body.since < today - timedelta(days=90):
        raise HTTPException(422, "Pick a start date within the last 90 days")
    since = datetime.combine(body.since, datetime.min.time(), tzinfo=IST)
    run = repo.backfill_start(since, user)
    log.info("%s started WATI backfill run %s from %s", user, run["id"], body.since)
    return run


def _check_db_secret(authorization: str | None) -> None:
    secret = repo.backfill_cron_secret()
    if not secret or not hmac.compare_digest(authorization or "", f"Bearer {secret}"):
        raise HTTPException(401, "Bad cron secret")


@app.post("/api/cron/ai-summaries", dependencies=[Depends(require_db)])
def ai_summaries_cron(authorization: str | None = Header(default=None)) -> dict:
    """Called every minute by Supabase while chats have new messages: Claude writes a short note
    per chat (needs ANTHROPIC_API_KEY on the API)."""
    _check_db_secret(authorization)
    return ai_summary.run_batch()


@app.post("/api/cron/wati-backfill", dependencies=[Depends(require_db)])
def backfill_cron(authorization: str | None = Header(default=None)) -> dict:
    """Called every 30 s by Supabase (pg_cron + pg_net) while a fetch is active, so it runs
    without a browser tab. The secret lives only in the database (private.job_settings)."""
    secret = repo.backfill_cron_secret()
    if not secret or not hmac.compare_digest(authorization or "", f"Bearer {secret}"):
        raise HTTPException(401, "Bad cron secret")
    run = repo.backfill_active_run()
    if run is None:
        return {"ran": False, "reason": "no active run"}
    try:
        run = wati_api.run_step(run["id"])
    except wati_api.WatiNotConfigured as e:
        raise HTTPException(400, str(e))
    return {"ran": not run.get("busy"), "id": run["id"], "status": run["status"],
            "numbers_done": run["numbers_done"], "messages_saved": run["messages_saved"],
            "last_error": run.get("last_error")}


@app.post("/api/wati/backfill/{run_id}/step", dependencies=[Depends(require_admin), Depends(require_db)])
def backfill_step(run_id: int) -> dict:
    """Do ~45 s of work. The dashboard calls this repeatedly until the run is done."""
    try:
        return wati_api.run_step(run_id)
    except LookupError:
        raise HTTPException(404, "No such run")
    except wati_api.WatiNotConfigured as e:
        raise HTTPException(400, str(e))


@app.post("/api/wati/backfill/{run_id}/cancel", dependencies=[Depends(require_admin), Depends(require_db)])
def backfill_cancel(run_id: int) -> dict:
    repo.backfill_cancel(run_id)
    return repo.backfill_run(run_id) or {}


class TeamMemberIn(BaseModel):
    email: EmailStr
    name: str | None = Field(None, max_length=80)
    role: Literal["admin", "support"] = "support"
    invite: bool = True                  # ignored: logins are created directly now


class TeamMemberUpdate(BaseModel):
    name: str | None = Field(None, max_length=80)
    role: Literal["admin", "support"] | None = None
    active: bool | None = None


@app.get("/api/team", dependencies=[Depends(require_super_admin), Depends(require_db)])
def team_list() -> dict:
    members = repo.team_list()
    try:
        logins = repo.team_logins()
    except Exception:                                   # migration not applied yet: still show the list
        log.exception("team_logins failed")
        logins = {}
    for m in members:
        info = logins.get(m["email"]) or {}
        m.update(has_login=info.get("has_login"), login_blocked=info.get("blocked"),
                 last_sign_in_at=info.get("last_sign_in_at"))
    return {"members": members, "server_admins": settings.admin_emails}


@app.post("/api/team", dependencies=[Depends(require_db)])
def team_add(body: TeamMemberIn, user: str = Depends(require_super_admin)) -> dict:
    """Add (or re-activate) a team member and create their login straight away - no invite email.
    They set their own password with "Forgot password?" on the login page."""
    email = str(body.email).lower()
    member = repo.team_upsert(email, body.name, body.role, user)
    auth_mod.forget_role(email)
    try:
        login = repo.team_ensure_login(email, body.name)
    except Exception as exc:
        log.exception("could not create login for %s", email)
        login = f"not created: {str(exc).splitlines()[0][:120]}"
    log.info("%s added team member %s as %s (login: %s)", user, email, body.role, login)
    return {"member": member, "login": login}


@app.patch("/api/team/{email}", dependencies=[Depends(require_db)])
def team_update(email: str, body: TeamMemberUpdate, user: str = Depends(require_super_admin)) -> dict:
    changes = body.model_dump(exclude_unset=True)
    if email.lower() == user and (changes.get("role") == "support" or changes.get("active") is False):
        raise HTTPException(400, "You can't remove your own admin access")
    member = repo.team_update(email, changes)
    if member is None:
        raise HTTPException(404, "Not on the team list")
    auth_mod.forget_role(email)
    if "active" in changes:                             # Remove access also blocks the login itself
        try:
            repo.team_set_login_blocked(email, not changes["active"])
        except Exception:
            log.exception("could not %sblock login for %s", "" if not changes["active"] else "un", email)
    log.info("%s updated team member %s: %s", user, email, changes)
    return member


@app.post("/api/team/{email}/login", dependencies=[Depends(require_db)])
def team_create_login(email: str, user: str = Depends(require_super_admin)) -> dict:
    """Create the login for someone already on the list (e.g. added before logins were automatic)."""
    try:
        result = repo.team_ensure_login(email.lower(), None)
    except Exception as exc:
        raise HTTPException(400, str(exc).splitlines()[0][:160])
    log.info("%s created login for %s (%s)", user, email, result)
    return {"login": result}


@app.get("/api/stats", dependencies=[Depends(current_user), Depends(require_db)])
def stats() -> dict:
    try:
        scoring.ensure_fresh()     # serverless has no timer: refresh here if data is stale
    except Exception:
        log.exception("Automatic refresh before stats failed")
    data = repo.dashboard_stats()
    data["model"] = scoring.model_info()
    return data


@app.get("/api/leads", dependencies=[Depends(current_user), Depends(require_db)])
def list_leads(f: repo.LeadFilters = Depends(lead_filters), page: int = Query(1, ge=1),
               page_size: int = Query(50, ge=1, le=200),
               sort: Sort = "score") -> dict:
    if page == 1:
        try:
            scoring.ensure_fresh()     # score leads the database added in the last minute
        except Exception:
            log.exception("Automatic refresh before lead list failed")
    rows, total = repo.list_leads(f, page, page_size, sort)
    return {"items": rows, "total": total, "page": page, "page_size": page_size}


EXPORT_COLUMNS = [
    ("Name", "name"), ("Phone", "phone"), ("Email", "email"), ("City", "city"),
    ("Course interest", "course_interest"), ("Program", "program_code"), ("Detected programs", "detected_programs"),
    ("Temperature", "temperature"), ("Score", "score"), ("Intent", "intent"), ("Status", "status"),
    ("Existing student", "is_student"), ("Courses bought", "student_courses"), ("Source", "source"),
    ("Messages", "message_count"), ("Last message", "last_message_at"), ("Why", "score_reasons"),
    ("Assigned to", "assigned_to"), ("Notes", "notes"), ("Added", "created_at"),
]


def _csv_value(key: str, value: object) -> str:
    if value is None:
        return ""
    if key == "score_reasons":
        value = "; ".join(f"{r.get('label')} ({r.get('points'):+d})" for r in (value or [])
                          if isinstance(r, dict) and r.get("points"))
    elif isinstance(value, list):
        value = ", ".join(map(str, value))
    elif isinstance(value, bool):
        value = "Yes" if value else "No"
    elif isinstance(value, datetime):
        value = value.strftime("%Y-%m-%d %H:%M")
    text = str(value)
    # Stop spreadsheet formula injection from chat text / imported names
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@app.get("/api/leads/export", dependencies=[Depends(require_admin), Depends(require_db)])
def export_leads(f: repo.LeadFilters = Depends(lead_filters), sort: Sort = "score") -> StreamingResponse:
    def generate() -> Iterator[str]:
        buf = io.StringIO()
        writer = csv.writer(buf)
        buf.write("﻿")   # Excel opens UTF-8 (Hindi names) correctly with a BOM
        writer.writerow([h for h, _ in EXPORT_COLUMNS])
        for row in repo.iter_leads(f, sort):
            writer.writerow([_csv_value(k, row.get(k)) for _, k in EXPORT_COLUMNS])
            if buf.tell() > 64_000:
                yield buf.getvalue()
                buf.seek(0)
                buf.truncate()
        yield buf.getvalue()

    name = f"leads-{datetime.now():%Y%m%d-%H%M}.csv"
    return StreamingResponse(generate(), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{name}"'})


MAX_EXCEL_ROWS = 20_000   # keeps the file under Vercel's 4.5 MB response limit


def _date_label(f: repo.LeadFilters) -> str:
    if f.date_from and f.date_from == f.date_to:
        return f"{f.date_from:%Y-%m-%d}"
    if f.date_from or f.date_to:
        return f"{f.date_from or 'start'}_to_{f.date_to or 'today'}"
    return f"all-{datetime.now(IST):%Y%m%d-%H%M}"


@app.get("/api/leads/export.xlsx", dependencies=[Depends(require_admin), Depends(require_db)])
def export_leads_excel(f: repo.LeadFilters = Depends(lead_filters), sort: Sort = "oldest") -> Response:
    """Excel sheet of the filtered leads (default: oldest first, so a day reads top to bottom)."""
    rows = []
    for row in repo.iter_leads(f, sort):
        rows.append(row)
        if len(rows) > MAX_EXCEL_ROWS:
            raise HTTPException(413, f"More than {MAX_EXCEL_ROWS:,} leads - pick a shorter date range")
    name = f"leads-{_date_label(f)}.xlsx"
    return Response(excel.build_workbook(rows),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@app.get("/api/leads/daily", dependencies=[Depends(current_user), Depends(require_db)])
def daily_sheets(days: int = Query(30, ge=1, le=366)) -> dict:
    """One sheet per finished day (IST). Today's sheet appears after midnight, once the day is complete."""
    today = datetime.now(IST).date()
    return {"today": today.isoformat(), "days": repo.daily_counts(days)}


@app.get("/api/leads/{lead_id}", dependencies=[Depends(current_user), Depends(require_db)])
def get_lead(lead_id: int) -> dict:
    lead = repo.get_lead(lead_id)
    if not lead:
        raise HTTPException(404, "Lead not found")
    return lead


class LeadUpdate(BaseModel):
    status: Status | None = None
    manual_temperature: Literal["hot", "warm", "cold"] | None = None
    team_label: Literal["good", "bad"] | None = None       # Real lead / Not a lead (trains the AI)
    notes: str | None = None
    assigned_to: str | None = None
    name: str | None = None
    email: EmailStr | None = None
    city: str | None = None
    course_interest: str | None = None


CallStatus = Literal["pending", "scheduled", "no_answer", "done", "not_needed"]


class CallUpdate(BaseModel):
    status: CallStatus | None = None
    assigned_to: str | None = Field(None, max_length=80)
    notes: str | None = Field(None, max_length=2000)
    scheduled_for: datetime | None = None


@app.get("/api/calls", dependencies=[Depends(current_user), Depends(require_db)])
def list_calls(view: Literal["open", "done", "all"] = "open", team: str | None = Query(None, max_length=20),
               search: str | None = Query(None, max_length=100), page: int = Query(1, ge=1),
               page_size: int = Query(50, ge=1, le=200)) -> dict:
    """Everyone who asked for a call (old AI-bot bookings + "call me" in WhatsApp chats)."""
    data = repo.list_calls(view, team, search, page_size, (page - 1) * page_size)
    return {**data, "page": page, "page_size": page_size}


@app.patch("/api/calls/{call_id}", dependencies=[Depends(require_db)])
def update_call(call_id: int, body: CallUpdate, user: str = Depends(current_user)) -> dict:
    changes = body.model_dump(exclude_unset=True)
    if changes.get("status") == "scheduled" and not changes.get("scheduled_for"):
        changes.pop("scheduled_for", None)          # keep any time already set
    row = repo.update_call(call_id, changes, user)
    if row is None:
        raise HTTPException(404, "Call not found")
    log.info("%s updated call %s: %s", user, call_id, sorted(changes))
    return row


@app.patch("/api/leads/{lead_id}", dependencies=[Depends(require_db)])
def update_lead(lead_id: int, body: LeadUpdate, user: str = Depends(current_user)) -> dict:
    changes = body.model_dump(include=body.model_fields_set)   # explicit null clears a field
    if "status" in changes and changes["status"] is None:
        raise HTTPException(422, "status cannot be empty")
    lead = repo.update_lead(lead_id, changes, user)
    if not lead:
        raise HTTPException(404, "Lead not found")
    log.info("%s updated lead %s: %s", user, lead_id, sorted(changes))
    return lead


async def _read_upload(file: UploadFile) -> list[dict]:
    limit = int(settings.max_upload_mb * 1024 * 1024)
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"File is larger than {settings.max_upload_mb} MB")
    try:
        return parse_upload(file.filename or "", data)
    except ImportFileError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/leads/import", dependencies=[Depends(require_db)])
async def import_leads(file: UploadFile = File(...), dry_run: bool = True,
                       user: str = Depends(require_admin)) -> dict:
    rows = await _read_upload(file)
    result = await run_in_threadpool(repo.import_rows, rows, file.filename or "upload", user, dry_run)
    if not dry_run:
        log.info("%s imported %s: %s", user, file.filename, result.get("summary"))
        await run_in_threadpool(scoring.score_all)
    return result


@app.get("/api/imports", dependencies=[Depends(require_admin), Depends(require_db)])
def imports(kind: Literal["leads", "students"] | None = None) -> list[dict]:
    return repo.import_history(kind=kind)


# --- Existing users (students) -------------------------------------------------

@app.get("/api/students", dependencies=[Depends(current_user), Depends(require_db)])
def list_students(search: str | None = Query(None, max_length=100), program: str | None = Query(None, max_length=40),
                  sort: Literal["name", "newest"] = "name", page: int = Query(1, ge=1),
                  page_size: int = Query(50, ge=1, le=200)) -> dict:
    data = repo.students_list(search, program, sort, page, page_size)
    return {**data, "page": page, "page_size": page_size}


@app.get("/api/students/{student_id}", dependencies=[Depends(current_user), Depends(require_db)])
def get_student(student_id: int) -> dict:
    data = repo.student_detail(student_id)
    if not data:
        raise HTTPException(404, "Student not found")
    return data


class StudentIn(BaseModel):
    phone: str = Field(min_length=10, max_length=20)
    name: str | None = Field(None, max_length=120)
    email: EmailStr | None = None
    city: str | None = Field(None, max_length=80)
    program_code: str | None = Field(None, max_length=40)
    course: str | None = Field(None, max_length=160)        # batch / course name as written
    purchase_date: date | None = None
    amount: float | None = Field(None, ge=0, le=10_000_000)


@app.post("/api/students", dependencies=[Depends(require_db)])
def add_student(body: StudentIn, user: str = Depends(require_admin)) -> dict:
    if sum(ch.isdigit() for ch in body.phone) < 10:
        raise HTTPException(422, "Enter a phone number with at least 10 digits")
    row = {k: (v.isoformat() if isinstance(v, date) else v) for k, v in body.model_dump().items() if v not in (None, "")}
    if "amount" in row:
        row["amount"] = str(row["amount"])
    result = repo.students_import([row], "Added by hand", user, False)
    log.info("%s added a student: %s", user, result.get("summary"))
    return result


@app.post("/api/students/import", dependencies=[Depends(require_db)])
async def import_students(file: UploadFile = File(...), dry_run: bool = True,
                          user: str = Depends(require_admin)) -> dict:
    rows = await _read_upload(file)
    result = await run_in_threadpool(repo.students_import, rows, file.filename or "upload", user, dry_run)
    if not dry_run:
        log.info("%s imported students from %s: %s", user, file.filename, result.get("summary"))
    return result


@app.get("/api/programs", dependencies=[Depends(current_user), Depends(require_db)])
def programs() -> list[dict]:
    return repo.programs()


@app.post("/api/scoring/run", dependencies=[Depends(current_user), Depends(require_db)])
def run_scoring() -> dict:
    return scoring.score_all()


@app.get("/api/model", dependencies=[Depends(current_user)])
def model_info() -> dict:
    if db.is_configured():
        scoring.sync_model()
    return scoring.model_info()


@app.post("/api/model/train", dependencies=[Depends(require_admin), Depends(require_db)])
def train() -> dict:
    result = scoring.train_model()
    if result.get("trained"):
        result["scoring"] = scoring.score_all()
    return result
