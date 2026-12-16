from datetime import datetime, timezone

import httpx
import pytest

from app import repo, wati_api

SINCE = datetime(2026, 11, 13, tzinfo=timezone.utc)
UNTIL = datetime(2026, 11, 18, 5, 10, tzinfo=timezone.utc)


def make_client(handler):
    return wati_api.WatiClient("https://live-mt-server.wati.io/123456/", "Bearer tok",
                               transport=httpx.MockTransport(handler), sleep=lambda s: None)


def test_contacts_v1_and_token_prefix():
    seen = {}

    def handler(req):
        seen["auth"] = req.headers["authorization"]
        seen["url"] = str(req.url)
        return httpx.Response(200, json={"result": "success", "contact_list": [
            {"wAid": "919876543210", "fullName": "Asha", "lastUpdated": "2026-11-15T10:00:00Z"},
            {"wAid": "123", "fullName": "bad number"}]})

    contacts = make_client(handler).contacts_page(1)
    assert seen["auth"] == "Bearer tok"
    assert seen["url"].startswith("https://live-mt-server.wati.io/123456/api/v1/getContacts")
    assert contacts == [{"digits": "919876543210", "name": "Asha",
                         "updated": datetime(2026, 11, 15, 10, tzinfo=timezone.utc)}]


def test_contacts_fall_back_to_v3():
    def handler(req):
        if "/api/v1/" in req.url.path:
            return httpx.Response(404)
        assert req.url.path in ("/123456/api/ext/v3/contacts", "/api/ext/v3/contacts")
        return httpx.Response(200, json={"contact_list": [{"wa_id": "919000000001", "name": "Ravi",
                                                           "last_updated": "2026-11-14T08:00:00Z"}]})

    assert make_client(handler).contacts_page(1)[0]["digits"] == "919000000001"


def test_rate_limit_retry_and_bad_token():
    calls = []

    def handler(req):
        calls.append(1)
        return httpx.Response(429, headers={"Retry-After": "1"}) if len(calls) == 1 else \
            httpx.Response(200, json={"messages": [], "link": {"nextPage": None}})

    assert make_client(handler).messages("919876543210", SINCE, UNTIL, 1) == ([], False)
    assert len(calls) == 2
    with pytest.raises(wati_api.WatiRefused) as e:
        make_client(lambda req: httpx.Response(401, text="Unauthorized: missing scope")).contacts_page(1)
    msg = str(e.value)        # every endpoint tried, with WATI's own reply
    assert "v1 getContacts: HTTP 401 Unauthorized: missing scope" in msg and "v3 contacts (host): HTTP 401" in msg


def test_refused_v1_falls_back_to_v3_and_remembers_it():
    paths = []

    def handler(req):
        paths.append(req.url.path)
        if "/api/v1/" in req.url.path or req.url.path.startswith("/374918/api/ext/v3/"):
            return httpx.Response(401)
        if req.url.path == "/api/ext/v3/contacts":
            return httpx.Response(200, json={"contact_list": [{"wa_id": "919000000001",
                                                               "last_updated": "2026-11-14T08:00:00Z"}]})
        if req.url.path == "/api/ext/v3/conversations/919000000001/messages":
            return httpx.Response(200, json={"messages": [{"id": "a", "created": "2026-11-14T08:00:00Z", "text": "hi"}]})
        return httpx.Response(404)

    c = wati_api.WatiClient("https://live-mt-server.wati.io/374918", "tok", transport=httpx.MockTransport(handler),
                            sleep=lambda s: None)
    assert c.contacts_page(1)[0]["digits"] == "919000000001"
    paths.clear()
    c.contacts_page(2)
    assert paths == ["/api/ext/v3/contacts"]          # remembered: no retrying v1 on every page
    items, more = c.messages("919000000001", SINCE, UNTIL, 1)
    assert items[0]["text"] == "hi" and more is False


def test_message_row():
    row = wati_api.message_row({"id": "abc", "created": "2026-11-14T09:00:00Z", "type": "text",
                                "text": "fees kitni hai", "owner": False}, "919876543210")
    assert row["direction"] == "in" and row["phone10"] == "9876543210" and row["wati_id"] == "backfill:abc"
    out = wati_api.message_row({"id": "x", "created": "2026-11-14T09:01:00Z", "type": "text", "text": "Hi", "owner": True},
                               "919876543210")
    assert out["direction"] == "out"
    assert wati_api.message_row({"eventType": "ticket", "id": "t"}, "919876543210") is None
    assert wati_api.message_row({"id": "s", "type": "text", "text": None}, "919876543210") is None


class FakeRepo:
    def __init__(self):
        self.run = {"id": 1, "status": "listing", "since": SINCE, "until": UNTIL, "contact_page": 0,
                    "contacts_seen": 0, "numbers_found": 0, "numbers_done": 0, "messages_saved": 0, "last_error": None}
        self.queue, self.saved = {}, []

    def install(self, mp):
        mp.setattr(repo, "backfill_run", lambda run_id=None: dict(self.run))
        mp.setattr(repo, "backfill_update", lambda run_id, **f: self.run.update(f))
        mp.setattr(repo, "backfill_queue", self.add)
        mp.setattr(repo, "backfill_next_number",
                   lambda run_id: next(({"wa_digits": d, "name": None} for d, done in sorted(self.queue.items()) if not done), None))
        mp.setattr(repo, "backfill_number_done", lambda run_id, d, n: self.queue.__setitem__(d, True))
        mp.setattr(repo, "save_wati_messages", lambda rows: self.saved.extend(rows) or len(rows))
        self.locked = False
        mp.setattr(repo, "acquire_job_lock", self.lock)
        mp.setattr(repo, "release_job_lock", lambda name: setattr(self, "locked", False))

    def lock(self, name, seconds=240):
        if self.locked:
            return False
        self.locked = True
        return True

    def add(self, run_id, contacts):
        new = [c for c in contacts if c["digits"] not in self.queue]
        for c in new:
            self.queue[c["digits"]] = False
        return len(new)


def test_full_run(monkeypatch):
    fake = FakeRepo()
    fake.install(monkeypatch)

    def handler(req):
        if req.url.path.endswith("/getContacts"):
            return httpx.Response(200, json={"contact_list": [
                {"wAid": "919876543210", "lastUpdated": "2026-11-15T10:00:00Z"},     # active in the gap
                {"wAid": "919111111111", "lastUpdated": "2026-10-01T10:00:00Z"}]})   # old: skipped
        assert req.url.params["from"] == "2026-11-13 00:00:00"
        page = int(req.url.params["pageNumber"])
        msgs = [{"id": f"m{page}", "created": "2026-11-14T09:00:00Z", "type": "text", "text": "hi", "owner": False},
                {"id": f"late{page}", "created": "2026-11-18T06:00:00Z", "type": "text", "text": "after webhook"}]
        return httpx.Response(200, json={"messages": msgs, "link": {"nextPage": "p2" if page == 1 else None}})

    run = wati_api.run_step(1, client=make_client(handler), budget=60)
    assert run["status"] == "done" and run["numbers_found"] == 1 and run["numbers_done"] == 1
    assert [r["wati_id"] for r in fake.saved] == ["backfill:m1", "backfill:m2"]   # paged; post-webhook dropped
    assert run["messages_saved"] == 2


def test_step_keeps_error_and_resumes(monkeypatch):
    fake = FakeRepo()
    fake.install(monkeypatch)
    run = wati_api.run_step(1, client=make_client(lambda req: httpx.Response(500)), budget=5)
    assert run["status"] == "listing" and "500" in run["last_error"]


def test_not_configured():
    with pytest.raises(wati_api.WatiNotConfigured):
        wati_api.WatiClient("", "")


def test_api_start_needs_settings_and_valid_date(monkeypatch):
    import dataclasses

    from fastapi.testclient import TestClient

    from app import auth, db, main

    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(auth, "_verify_token", lambda token: "team@example.com")
    monkeypatch.setattr(auth, "settings", dataclasses.replace(auth.settings, admin_emails=["team@example.com"]))
    client = TestClient(main.app)
    h = {"Authorization": "Bearer good"}
    monkeypatch.setattr(main, "settings", dataclasses.replace(main.settings, wati_api_url="", wati_api_token=""))
    assert client.post("/api/wati/backfill", json={"since": "2026-11-13"}, headers=h).status_code == 400
    monkeypatch.setattr(main, "settings", dataclasses.replace(main.settings, wati_api_url="https://x/1", wati_api_token="t"))
    started = {}
    monkeypatch.setattr(repo, "backfill_start", lambda since, by: started.update(since=since, by=by) or {"id": 7})
    assert client.post("/api/wati/backfill", json={"since": "2001-01-01"}, headers=h).status_code == 422
    today = datetime.now(main.IST).date().isoformat()
    r = client.post("/api/wati/backfill", json={"since": today}, headers=h)
    assert r.status_code == 200 and r.json()["id"] == 7
    assert started["by"] == "team@example.com" and started["since"].utcoffset().total_seconds() == 19800


def test_busy_run_is_not_worked_twice(monkeypatch):
    fake = FakeRepo()
    fake.install(monkeypatch)
    fake.locked = True                       # another step is still running
    run = wati_api.run_step(1, client=make_client(lambda req: pytest.fail("must not call WATI")), budget=5)
    assert run["busy"] is True and run["contact_page"] == 0


def test_newest_first_history_stops_at_start_date(monkeypatch):
    fake = FakeRepo()
    fake.install(monkeypatch)
    fake.run.update(status="fetching")
    fake.queue["919876543210"] = False
    pages = []

    def handler(req):
        page = int(req.url.params["pageNumber"])
        pages.append(page)
        msgs = [{"id": "new", "created": "2026-11-15T09:00:00Z", "text": "fees?"},
                {"id": "old", "created": "2026-11-01T09:00:00Z", "text": "old chat"}]   # newest first
        return httpx.Response(200, json={"messages": msgs, "link": {"nextPage": "more"}})

    run = wati_api.run_step(1, client=make_client(handler), budget=60)
    assert pages == [1] and run["status"] == "done"            # no need to read older pages
    assert [r["wati_id"] for r in fake.saved] == ["backfill:new"]


def test_out_of_time_mid_number_is_redone_next_step(monkeypatch):
    fake = FakeRepo()
    fake.install(monkeypatch)
    fake.run.update(status="fetching")
    fake.queue["919876543210"] = False

    def handler(req):
        page = int(req.url.params["pageNumber"])
        return httpx.Response(200, json={"messages": [{"id": f"m{page}", "created": "2026-11-15T09:00:00Z", "text": "hi"}],
                                         "link": {"nextPage": "more"}})

    run = wati_api.run_step(1, client=make_client(handler), budget=0)
    assert fake.queue["919876543210"] is False and run["status"] == "fetching" and run["numbers_done"] == 0
    assert fake.locked is False                                # lock always released


def test_cron_endpoint_checks_db_secret_and_runs_a_step(monkeypatch):
    from fastapi.testclient import TestClient

    from app import db, main

    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(repo, "backfill_cron_secret", lambda: "db-secret")
    client = TestClient(main.app)
    assert client.post("/api/cron/wati-backfill").status_code == 401
    assert client.post("/api/cron/wati-backfill", headers={"Authorization": "Bearer wrong"}).status_code == 401

    monkeypatch.setattr(repo, "backfill_active_run", lambda: None)
    r = client.post("/api/cron/wati-backfill", headers={"Authorization": "Bearer db-secret"})
    assert r.status_code == 200 and r.json()["ran"] is False

    monkeypatch.setattr(repo, "backfill_active_run", lambda: {"id": 1})
    monkeypatch.setattr(wati_api, "run_step", lambda run_id: {"id": run_id, "status": "fetching", "numbers_done": 5,
                                                              "messages_saved": 9, "last_error": None})
    r = client.post("/api/cron/wati-backfill", headers={"Authorization": "Bearer db-secret"})
    assert r.json() == {"ran": True, "id": 1, "status": "fetching", "numbers_done": 5, "messages_saved": 9,
                        "last_error": None}


def test_cron_endpoint_refuses_when_no_secret_in_db(monkeypatch):
    from fastapi.testclient import TestClient

    from app import db, main

    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(repo, "backfill_cron_secret", lambda: None)
    assert TestClient(main.app).post("/api/cron/wati-backfill", headers={"Authorization": "Bearer "}).status_code == 401
