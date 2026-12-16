import os

os.environ.setdefault("AUTH_DISABLED", "false")
os.environ["WATI_WEBHOOK_SECRET"] = "s3cret-webhook-value"

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import db, main, repo, wati
from app.config import Settings

INCOMING = {"eventType": "message", "id": "6928247827", "waId": "919876543210", "senderName": "Maya",
            "type": "text", "text": "Fees kitni hai?", "owner": False, "timestamp": "1763280000"}


def test_parse_incoming_text():
    row = wati.parse_event(INCOMING)
    assert row["direction"] == "in" and row["phone10"] == "9876543210" and row["wa_digits"] == "919876543210"
    assert row["content"] == "Fees kitni hai?" and row["sender_name"] == "Maya"
    assert row["wati_id"] == "message:6928247827"
    assert row["created_at"] == datetime.fromtimestamp(1763280000, tz=timezone.utc)


def test_parse_outgoing_and_status_events():
    out = wati.parse_event({"eventType": "sessionMessageSent_v2", "id": "x1", "waId": "+91 98765 43210", "text": "Hi!"})
    assert out["direction"] == "out" and out["sender_name"] is None and out["phone10"] == "9876543210"
    assert wati.parse_event({"eventType": "sentMessageDELIVERED_v2", "waId": "919876543210"}) is None
    assert wati.parse_event({"eventType": "message", "waId": "12345"}) is None      # not a phone number
    assert wati.parse_event(["not", "a", "dict"]) is None


def test_parse_media_and_bad_timestamp():
    row = wati.parse_event({"eventType": "message", "waId": "919876543210", "type": "image",
                            "data": {"caption": "screenshot"}, "timestamp": "not-a-date"})
    assert row["msg_type"] == "image" and row["content"] == "screenshot"
    assert abs((row["created_at"] - datetime.now(timezone.utc)).total_seconds()) < 5
    assert row["wati_id"] is None


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(main, "settings", Settings())
    return TestClient(main.app)


def test_webhook_stores_message(client, monkeypatch):
    saved = []
    monkeypatch.setattr(repo, "save_wati_message", lambda row, raw: saved.append((row, raw)) or True)
    r = client.post("/api/webhooks/wati/s3cret-webhook-value", json=INCOMING)
    assert r.status_code == 200 and r.json()["stored"] is True and r.json()["duplicate"] is False
    assert saved[0][0]["phone10"] == "9876543210" and saved[0][1] == INCOMING


def test_webhook_wrong_secret_and_ignored_events(client, monkeypatch):
    monkeypatch.setattr(repo, "save_wati_message", lambda row, raw: pytest.fail("must not store"))
    assert client.post("/api/webhooks/wati/wrong", json=INCOMING).status_code == 401
    r = client.post("/api/webhooks/wati/s3cret-webhook-value", json={"eventType": "sentMessageREAD", "waId": "919876543210"})
    assert r.status_code == 200 and r.json()["stored"] is False
    assert client.post("/api/webhooks/wati/s3cret-webhook-value", content=b"not json").status_code == 400
