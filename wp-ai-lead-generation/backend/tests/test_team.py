import pytest
from fastapi.testclient import TestClient

from app import auth, db, main, repo, team

ADMIN = {"Authorization": "Bearer admin"}          # team@example.com, in ADMIN_EMAILS
SUPPORT = {"Authorization": "Bearer support"}      # khushi@example.com, support in team_members
OUTSIDER = {"Authorization": "Bearer outsider"}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(auth, "_verify_token", lambda t: {"admin": "team@example.com", "support": "khushi@example.com",
                                                          "outsider": "stranger@example.com"}[t])
    monkeypatch.setattr(repo, "team_member_role", lambda e: {"khushi@example.com": "support"}.get(e))
    auth._roles.clear()
    monkeypatch.setattr(repo, "list_leads", lambda f, p, s, sort: ([], 0))
    monkeypatch.setattr(repo, "list_calls", lambda *a: {"counts": {}, "total": 0, "items": []})
    return TestClient(main.app)


def test_roles_on_me(client):
    assert client.get("/api/me", headers=ADMIN).json() == {"email": "team@example.com", "role": "admin", "super_admin": True}
    assert client.get("/api/me", headers=SUPPORT).json() == {"email": "khushi@example.com", "role": "support", "super_admin": False}
    r = client.get("/api/me", headers=OUTSIDER)
    assert r.status_code == 403 and "not on the team" in r.json()["detail"]


def test_support_works_leads_and_calls_but_not_admin_pages(client):
    assert client.get("/api/leads", headers=SUPPORT).status_code == 200
    assert client.get("/api/calls", headers=SUPPORT).status_code == 200
    for method, path in [("get", "/api/leads/export"), ("get", "/api/leads/export.xlsx"), ("get", "/api/imports"),
                         ("post", "/api/model/train"), ("get", "/api/team"), ("get", "/api/wati/backfill")]:
        r = getattr(client, method)(path, headers=SUPPORT)
        assert r.status_code == 403 and r.json()["detail"] in ("Admins only", "Only the super admin can manage the team"), path
    r = client.post("/api/leads/import", headers=SUPPORT, files={"file": ("l.csv", b"phone\n9876543210\n", "text/csv")})
    assert r.status_code == 403


def test_database_down_keeps_admins_in(client, monkeypatch):
    def boom(email):
        raise RuntimeError("db down")
    monkeypatch.setattr(repo, "team_member_role", boom)
    auth._roles.clear()
    assert client.get("/api/me", headers=ADMIN).status_code == 200
    assert client.get("/api/me", headers=SUPPORT).status_code == 403


def test_admin_adds_member_and_login_is_created(client, monkeypatch):
    added, logins = {}, []
    monkeypatch.setattr(repo, "team_upsert", lambda e, n, r, by: added.update(email=e, name=n, role=r, by=by) or added)
    monkeypatch.setattr(repo, "team_ensure_login", lambda e, n: logins.append((e, n)) or "created")
    r = client.post("/api/team", headers=ADMIN, json={"email": "Ramiza@Example.com", "name": "Ramiza", "role": "support"})
    assert r.status_code == 200 and r.json()["login"] == "created"
    assert added == {"email": "ramiza@example.com", "name": "Ramiza", "role": "support", "by": "team@example.com"}
    assert logins == [("ramiza@example.com", "Ramiza")]
    assert client.post("/api/team", headers=SUPPORT, json={"email": "x@example.com"}).status_code == 403
    assert client.post("/api/team", headers=ADMIN, json={"email": "not-an-email"}).status_code == 422


def test_login_failure_still_adds_to_list(client, monkeypatch):
    monkeypatch.setattr(repo, "team_upsert", lambda *a: {"email": "z@example.com"})
    def boom(e, n):
        raise RuntimeError("permission denied for function team_ensure_login")
    monkeypatch.setattr(repo, "team_ensure_login", boom)
    r = client.post("/api/team", headers=ADMIN, json={"email": "z@example.com"})
    assert r.status_code == 200 and r.json()["login"].startswith("not created: permission denied")


def test_remove_access_blocks_the_login(client, monkeypatch):
    blocked = []
    monkeypatch.setattr(repo, "team_update", lambda e, c: {"email": e, **c})
    monkeypatch.setattr(repo, "team_set_login_blocked", lambda e, b: blocked.append((e, b)))
    assert client.patch("/api/team/khushi@example.com", headers=ADMIN, json={"active": False}).status_code == 200
    assert client.patch("/api/team/khushi@example.com", headers=ADMIN, json={"active": True}).status_code == 200
    assert client.patch("/api/team/khushi@example.com", headers=ADMIN, json={"role": "admin"}).status_code == 200
    assert blocked == [("khushi@example.com", True), ("khushi@example.com", False)]     # role change: no block call


def test_team_list_shows_login_state(client, monkeypatch):
    monkeypatch.setattr(repo, "team_list", lambda: [{"email": "a@example.com", "active": True}, {"email": "b@example.com", "active": True}])
    monkeypatch.setattr(repo, "team_logins", lambda: {"a@example.com": {"has_login": True, "blocked": False, "last_sign_in_at": None}})
    members = client.get("/api/team", headers=ADMIN).json()["members"]
    assert members[0]["has_login"] is True and members[1]["has_login"] is None
    r = client.post("/api/team/b@example.com/login", headers=SUPPORT)
    assert r.status_code == 403


def test_admin_cannot_remove_own_access(client, monkeypatch):
    monkeypatch.setattr(repo, "team_update", lambda e, c: {"email": e, **c})
    assert client.patch("/api/team/team@example.com", headers=ADMIN, json={"active": False}).status_code == 400
    r = client.patch("/api/team/khushi@example.com", headers=ADMIN, json={"role": "admin"})
    assert r.status_code == 200 and r.json()["role"] == "admin"
    monkeypatch.setattr(repo, "team_update", lambda e, c: None)
    assert client.patch("/api/team/nobody@example.com", headers=ADMIN, json={"active": False}).status_code == 404


def test_send_invite_calls_supabase(monkeypatch):
    import dataclasses

    import httpx
    sent = {}

    def fake_post(url, params=None, headers=None, json=None, timeout=None):
        sent.update(url=url, params=params, headers=headers, json=json)
        return httpx.Response(200, json={})

    monkeypatch.setattr(team, "settings", dataclasses.replace(team.settings, supabase_url="https://x.supabase.co",
                                                              supabase_service_role_key="srk"))
    monkeypatch.setattr(team.httpx, "post", fake_post)
    assert team.send_invite("a@example.com", "A") == "invited"
    assert sent["url"] == "https://x.supabase.co/auth/v1/invite" and sent["headers"]["apikey"] == "srk"
    assert sent["params"]["redirect_to"] == team.settings.dashboard_url and sent["json"]["email"] == "a@example.com"
    monkeypatch.setattr(team.httpx, "post", lambda *a, **k: httpx.Response(422, json={"msg": "already registered"}))
    assert team.send_invite("a@example.com") == "already_user"


def test_admin_from_team_page_cannot_manage_the_team(client, monkeypatch):
    monkeypatch.setattr(repo, "team_member_role", lambda e: {"khushi@example.com": "admin"}.get(e))   # e.g. Sagar
    auth._roles.clear()
    assert client.get("/api/me", headers=SUPPORT).json() == {"email": "khushi@example.com", "role": "admin", "super_admin": False}
    assert client.get("/api/team", headers=SUPPORT).status_code == 403                  # no Team page
    assert client.post("/api/team", headers=SUPPORT, json={"email": "x@example.com"}).status_code == 403
    assert client.patch("/api/team/a@example.com", headers=SUPPORT, json={"active": False}).status_code == 403
    assert client.post("/api/team/a@example.com/login", headers=SUPPORT).status_code == 403
    assert auth.require_admin("khushi@example.com") == "khushi@example.com"             # other admin pages still open
    auth._roles.clear()
