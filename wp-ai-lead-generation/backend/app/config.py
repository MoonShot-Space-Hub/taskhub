from __future__ import annotations

import os
from dataclasses import dataclass, field

from dotenv import load_dotenv

load_dotenv()


def _list(value: str | None) -> list[str]:
    return [v.strip() for v in (value or "").split(",") if v.strip()]


def _bool(value: str | None) -> bool:
    return (value or "").strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class Settings:
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", ""))
    supabase_url: str = field(default_factory=lambda: os.getenv("SUPABASE_URL", "").rstrip("/"))
    supabase_anon_key: str = field(default_factory=lambda: os.getenv("SUPABASE_ANON_KEY", ""))
    admin_emails: list[str] = field(default_factory=lambda: [e.lower() for e in _list(os.getenv("ADMIN_EMAILS"))])
    cors_origins: list[str] = field(default_factory=lambda: _list(os.getenv("CORS_ORIGINS", "http://localhost:5173")))
    # Optional regex for extra allowed origins, e.g. Vercel preview URLs of *your* dashboard project:
    # https://wp-ai-lead-dashboard(-[a-z0-9-]+)?\.vercel\.app
    cors_origin_regex: str | None = field(default_factory=lambda: os.getenv("CORS_ORIGIN_REGEX") or None)
    auth_disabled: bool = field(default_factory=lambda: _bool(os.getenv("AUTH_DISABLED")))
    # Serverless hosts (Vercel) have no always-on process: the timer is off there and
    # scoring runs from the cron endpoint + automatically when data is older than STALE_MINUTES.
    serverless: bool = field(default_factory=lambda: bool(os.getenv("VERCEL")) or _bool(os.getenv("SERVERLESS")))
    score_interval_minutes: int = field(default_factory=lambda: int(os.getenv("SCORE_INTERVAL_MINUTES", "15")))
    # 0 = scores only update with the dashboard's Refresh button and the 7:00 AM IST daily run
    stale_minutes: int = field(default_factory=lambda: int(os.getenv("STALE_MINUTES", "0")))
    cron_secret: str = field(default_factory=lambda: os.getenv("CRON_SECRET", ""))
    # Secret part of the WATI webhook URL: https://<api>/api/webhooks/wati/<WATI_WEBHOOK_SECRET>
    # Sends invite emails from the Team page (Supabase -> Project Settings -> API -> service_role). Secret.
    supabase_service_role_key: str = field(default_factory=lambda: os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""))
    # Where invite / password-reset emails send people
    dashboard_url: str = field(default_factory=lambda: os.getenv("DASHBOARD_URL", "https://wp-ai-lead-dashboard.vercel.app"))
    wati_webhook_secret: str = field(default_factory=lambda: os.getenv("WATI_WEBHOOK_SECRET", ""))
    # WATI REST API (only for "fetch past chats"): WATI -> API Docs shows both values
    wati_api_url: str = field(default_factory=lambda: os.getenv("WATI_API_URL", ""))      # e.g. https://live-mt-server.wati.io/123456
    wati_api_token: str = field(default_factory=lambda: os.getenv("WATI_API_TOKEN", ""))
    # WhatsApp call-booking bot: off | test (only CALL_BOT_TEST_NUMBERS) | on (everyone)
    call_bot_mode: str = field(default_factory=lambda: os.getenv("CALL_BOT_MODE", "off"))
    call_bot_test_numbers: list[str] = field(default_factory=lambda: [
        "".join(ch for ch in n if ch.isdigit())[-10:] for n in _list(os.getenv("CALL_BOT_TEST_NUMBERS"))])
    # WATI token allowed to SEND messages (conversationsv3:write). Falls back to WATI_API_TOKEN.
    wati_send_token: str = field(default_factory=lambda: os.getenv("WATI_SEND_TOKEN", ""))
    # AI chat summaries (Claude). Off until ANTHROPIC_API_KEY is set on the API.
    anthropic_api_key: str = field(default_factory=lambda: os.getenv("ANTHROPIC_API_KEY", ""))
    ai_summary_model: str = field(default_factory=lambda: os.getenv("AI_SUMMARY_MODEL", "claude-opus-5-5"))
    ai_summary_effort: str = field(default_factory=lambda: os.getenv("AI_SUMMARY_EFFORT", "low"))
    ai_summary_max_per_run: int = field(default_factory=lambda: int(os.getenv("AI_SUMMARY_MAX_PER_RUN", "25")))
    # The AI model nudges the rules score by at most this many points (it never replaces the rules)
    ml_max_points: int = field(default_factory=lambda: int(os.getenv("ML_MAX_POINTS", "12")))
    # Vercel rejects request bodies over 4.5 MB, so keep uploads under that by default
    max_upload_mb: float = field(default_factory=lambda: float(os.getenv("MAX_UPLOAD_MB", "4")))


settings = Settings()
