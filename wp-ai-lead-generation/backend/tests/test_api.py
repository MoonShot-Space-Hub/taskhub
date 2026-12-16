import os

os.environ["AUTH_DISABLED"] = "false"
os.environ["ADMIN_EMAILS"] = "team@example.com"
os.environ["DATABASE_URL"] = ""

import pytest
from fastapi.testclient import TestClient

from app import auth, db, main, repo, scoring


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(scoring, "ensure_fresh", lambda: None)
    monkeypatch.setattr(auth, "_verify_token", lambda token: {"good": "team@example.com"}.get(token, "stranger@x.com"))
    return TestClient(main.app)


AUTH = {"Authorization": "Bearer good"}


def test_health_is_public(client):
    assert client.get("/api/health").json()["ok"] is True


def test_requires_login(client):
    assert client.get("/api/stats").status_code == 401


def test_rejects_emails_not_on_team(client):
    r = client.get("/api/stats", headers={"Authorization": "Bearer other"})
    assert r.status_code == 403


def test_list_leads_passes_filters(client, monkeypatch):
    seen = {}

    def fake_list(f, page, size, sort):
        seen.update(f=f, page=page, size=size, sort=sort)
        return [{"id": 1, "name": "A"}], 1

    monkeypatch.setattr(repo, "list_leads", fake_list)
    r = client.get("/api/leads?temperature=hot&student=no&page=2&sort=recent", headers=AUTH)
    assert r.status_code == 200 and r.json()["total"] == 1
    assert seen["f"].temperature == "hot" and seen["f"].student == "no" and seen["page"] == 2


def test_bad_filter_value_rejected(client):
    assert client.get("/api/leads?temperature=boiling", headers=AUTH).status_code == 422


def test_export_csv_escapes_formulas(client, monkeypatch):
    monkeypatch.setattr(repo, "iter_leads", lambda f, sort="score": iter([
        {"name": "=HYPERLINK(\"x\")", "phone": "+919876543210", "temperature": "hot", "score": 80,
         "is_student": False, "score_reasons": [{"label": "Asked about fees", "points": 12}]}]))
    r = client.get("/api/leads/export", headers=AUTH)
    assert r.status_code == 200
    body = r.content.decode("utf-8-sig")
    assert body.splitlines()[0].startswith("Name,Phone")
    assert "'=HYPERLINK" in body and "Asked about fees (+12)" in body


def test_import_dry_run(client, monkeypatch):
    captured = {}

    def fake_import(rows, name, by, dry):
        captured.update(rows=rows, by=by, dry=dry)
        return {"dry_run": dry, "summary": {"total_rows": len(rows)}, "rows": []}

    monkeypatch.setattr(repo, "import_rows", fake_import)
    r = client.post("/api/leads/import", headers=AUTH,
                    files={"file": ("l.csv", b"phone,name\n9876543210,A\n", "text/csv")})
    assert r.status_code == 200 and r.json()["dry_run"] is True
    assert captured == {"rows": [{"phone": "9876543210", "name": "A"}], "by": "team@example.com", "dry": True}


def test_import_bad_file(client):
    r = client.post("/api/leads/import", headers=AUTH, files={"file": ("l.csv", b"name\nA\n", "text/csv")})
    assert r.status_code == 400


def test_cron_requires_secret(client, monkeypatch):
    from app import scoring
    from app.config import settings
    monkeypatch.setattr(scoring, "score_all", lambda: {"scored": 3})
    object.__setattr__(settings, "cron_secret", "s3cret-value-123456")
    try:
        assert client.get("/api/cron/score").status_code == 401
        assert client.get("/api/cron/score", headers={"Authorization": "Bearer wrong"}).status_code == 401
        r = client.get("/api/cron/score", headers={"Authorization": "Bearer s3cret-value-123456"})
        assert r.status_code == 200 and r.json() == {"scored": 3}
    finally:
        object.__setattr__(settings, "cron_secret", "")


def test_cron_disabled_without_secret(client):
    assert client.get("/api/cron/score", headers={"Authorization": "Bearer "}).status_code == 503


def test_stats_refreshes_stale_data(client, monkeypatch):
    from app import scoring
    calls = []
    monkeypatch.setattr(scoring, "ensure_fresh", lambda: calls.append(1))
    monkeypatch.setattr(repo, "dashboard_stats", lambda: {"bot_users": 1})
    r = client.get("/api/stats", headers=AUTH)
    assert r.status_code == 200 and calls == [1]


def test_students_list_requires_login(client):
    assert client.get("/api/students").status_code == 401


def test_students_list_passes_params(client, monkeypatch):
    seen = {}
    monkeypatch.setattr(repo, "students_list",
                        lambda s, p, sort, page, size: seen.update(s=s, p=p, sort=sort, page=page) or {"total": 0, "items": []})
    r = client.get("/api/students?search=asha&program=TIM&sort=newest&page=3", headers=AUTH)
    assert r.status_code == 200 and seen == {"s": "asha", "p": "TIM", "sort": "newest", "page": 3}


def test_add_student_validates_and_sends_one_row(client, monkeypatch):
    got = {}
    monkeypatch.setattr(repo, "students_import",
                        lambda rows, name, by, dry: got.update(rows=rows, by=by, dry=dry) or {"summary": {}})
    assert client.post("/api/students", headers=AUTH, json={"phone": "12345"}).status_code == 422
    assert client.post("/api/students", headers=AUTH, json={"phone": "98765 43210", "email": "bad"}).status_code == 422
    r = client.post("/api/students", headers=AUTH, json={
        "phone": "+91 98765 43210", "name": "Asha", "program_code": "TIM", "purchase_date": "2026-11-16", "amount": 4999})
    assert r.status_code == 200
    assert got["dry"] is False and got["by"] == "team@example.com"
    assert got["rows"] == [{"phone": "+91 98765 43210", "name": "Asha", "program_code": "TIM",
                            "purchase_date": "2026-11-16", "amount": "4999.0"}]


def test_student_import_reads_date_and_amount_columns(client, monkeypatch):
    got = {}
    monkeypatch.setattr(repo, "students_import", lambda rows, name, by, dry: got.update(rows=rows, dry=dry) or {"rows": []})
    csv_data = b"Name,Mobile,Course,Purchase Date,Amount Paid\nRavi,9876543210,TIM,16/11/2026,4999\n"
    r = client.post("/api/students/import", headers=AUTH, files={"file": ("s.csv", csv_data, "text/csv")})
    assert r.status_code == 200 and got["dry"] is True
    assert got["rows"] == [{"name": "Ravi", "phone": "9876543210", "course": "TIM",
                            "purchase_date": "16/11/2026", "amount": "4999"}]


def test_patch_only_sends_given_fields(client, monkeypatch):
    got = {}
    monkeypatch.setattr(repo, "update_lead", lambda i, c, user=None: got.update(c) or {"id": i})
    r = client.patch("/api/leads/5", headers=AUTH, json={"manual_temperature": None, "status": "contacted"})
    assert r.status_code == 200
    assert got == {"manual_temperature": None, "status": "contacted"}


def test_date_filters_and_sort(client, monkeypatch):
    seen = {}
    monkeypatch.setattr(repo, "list_leads", lambda f, p, s, sort: (seen.update(f=f, sort=sort), ([], 0))[1])
    r = client.get("/api/leads?date_from=2026-11-01&date_to=2026-11-15&sort=oldest", headers=AUTH)
    assert r.status_code == 200
    assert str(seen["f"].date_from) == "2026-11-01" and str(seen["f"].date_to) == "2026-11-15"
    assert seen["sort"] == "oldest"
    where, params = seen["f"].where()
    assert "Asia/Kolkata" in where and len(params) == 2


def test_date_range_backwards_rejected(client):
    assert client.get("/api/leads?date_from=2026-11-15&date_to=2026-11-01", headers=AUTH).status_code == 422


def test_export_excel_one_day(client, monkeypatch):
    import io
    from datetime import datetime, timezone

    from openpyxl import load_workbook

    seen = {}

    def fake_iter(f, sort="score"):
        seen.update(f=f, sort=sort)
        return iter([
            {"name": "=cmd", "phone": "+919876543210", "temperature": "hot", "score": 80, "is_student": False,
             "created_at": datetime(2026, 11, 14, 20, 0, tzinfo=timezone.utc),   # 15 Nov 01:30 IST
             "score_reasons": [{"label": "Asked about fees", "points": 12}]},
            {"name": "B", "phone": "+919000000000", "temperature": "cold", "score": 20, "is_student": True,
             "created_at": datetime(2026, 11, 15, 5, 0, tzinfo=timezone.utc)}])

    monkeypatch.setattr(repo, "iter_leads", fake_iter)
    r = client.get("/api/leads/export.xlsx?date_from=2026-11-15&date_to=2026-11-15", headers=AUTH)
    assert r.status_code == 200
    assert 'filename="leads-2026-11-15.xlsx"' in r.headers["content-disposition"]
    assert seen["sort"] == "oldest"
    wb = load_workbook(io.BytesIO(r.content))
    leads = list(wb["Leads"].values)
    assert leads[0][:3] == ("Date added", "Time added", "Name")
    assert leads[1][0].date().isoformat() == "2026-11-15" and leads[1][1] == "01:30"
    assert leads[1][2] == "'=cmd" and leads[1][6] == "New lead" and leads[2][6] == "Existing student"
    assert "Asked about fees (+12)" in leads[1]
    by_day = list(wb["By day"].values)
    assert by_day[1][1:] == (2, 1, 0, 1, 1, 0, 1)   # total, new, customers, students, hot, warm, cold


def test_daily_sheets(client, monkeypatch):
    monkeypatch.setattr(repo, "daily_counts", lambda days: [{"day": "2026-11-15", "total": 3}])
    r = client.get("/api/leads/daily?days=7", headers=AUTH)
    assert r.status_code == 200 and r.json()["days"][0]["total"] == 3


def test_ensure_fresh_scores_pending_leads(monkeypatch):
    from datetime import datetime, timezone

    import dataclasses

    calls = []
    monkeypatch.setattr(scoring, "score_all", lambda: calls.append(1) or {"scored": 1})
    monkeypatch.setattr(repo, "score_freshness", lambda: {"last": datetime.now(timezone.utc), "pending": True})
    assert scoring.ensure_fresh() is None and calls == []      # default: Refresh button + 7 AM run only
    monkeypatch.setattr(scoring, "settings", dataclasses.replace(scoring.settings, stale_minutes=10))
    assert scoring.ensure_fresh() == {"scored": 1}
    monkeypatch.setattr(repo, "score_freshness", lambda: {"last": datetime.now(timezone.utc), "pending": False})
    assert scoring.ensure_fresh() is None and calls == [1]


def test_kind_filter_and_customer_label(client, monkeypatch):
    from app import excel

    seen = {}
    monkeypatch.setattr(repo, "list_leads", lambda f, p, s, sort: (seen.update(f=f), ([], 0))[1])
    assert client.get("/api/leads?kind=prospect", headers=AUTH).status_code == 200
    where, _ = seen["f"].where()
    assert "is_student is not true" in where and "not in ('support', 'refund', 'complaint')" in where
    client.get("/api/leads?kind=customer", headers=AUTH)
    assert "and not coalesce(l.intent" in seen["f"].where()[0]
    assert client.get("/api/leads?kind=bogus", headers=AUTH).status_code == 422
    assert excel.lead_kind({"is_student": False, "intent": "support"}) == "Customer (paid / support)"
    assert excel.lead_kind({"is_student": False, "intent": "sales"}) == "New lead"
    assert excel.lead_kind({"is_student": True, "intent": "support"}) == "Existing student"


def test_calls_list_and_update(client, monkeypatch):
    seen = {}

    def fake_list(view, team, search, limit, offset):
        seen.update(view=view, team=team, search=search, limit=limit, offset=offset)
        return {"counts": {"pending": 3, "scheduled": 1, "no_answer": 0, "done": 2}, "total": 1,
                "items": [{"id": 7, "phone10": "9876543210", "status": "pending"}]}

    monkeypatch.setattr(repo, "list_calls", fake_list)
    r = client.get("/api/calls?view=open&team=Sales&page=2&page_size=20", headers=AUTH)
    assert r.status_code == 200 and r.json()["counts"]["pending"] == 3
    assert seen == {"view": "open", "team": "Sales", "search": None, "limit": 20, "offset": 20}
    assert client.get("/api/calls?view=bogus", headers=AUTH).status_code == 422
    assert client.get("/api/calls").status_code == 401

    updates = {}
    monkeypatch.setattr(repo, "update_call",
                        lambda cid, changes, user: updates.update(cid=cid, changes=changes, user=user) or {"id": cid, **changes})
    r = client.patch("/api/calls/7", headers=AUTH, json={"status": "done", "notes": "Spoke, will join Dec batch"})
    assert r.status_code == 200 and updates == {"cid": 7, "user": "team@example.com",
                                                 "changes": {"status": "done", "notes": "Spoke, will join Dec batch"}}
    assert client.patch("/api/calls/7", headers=AUTH, json={"status": "maybe"}).status_code == 422
    monkeypatch.setattr(repo, "update_call", lambda cid, changes, user: None)
    assert client.patch("/api/calls/99", headers=AUTH, json={"status": "done"}).status_code == 404
