import dataclasses
import json
from types import SimpleNamespace

import pytest

from app import ai_summary, repo, weak

NOTE = {"summary": "Asked fees for ABCT and wants to join.", "what_they_want": "Join ABCT with AI",
        "stage": "ready_to_buy", "is_real_lead": True, "programs": ["ABCT with AI"], "objections": [],
        "urgency": "high", "language": "Hinglish", "next_step": "Send the payment link and call today."}


class FakeClient:
    """Stands in for anthropic.Anthropic(): records the request, returns a canned response."""

    def __init__(self, response=None, error=None):
        self.calls, self.response, self.error = [], response, error
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.response


def _response(text=json.dumps(NOTE), stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, stop_details=SimpleNamespace(category="cyber"),
                           content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=text)])


def test_mask_hides_contact_details_and_payment_ids():
    t = ai_summary.mask("call 98765 43210 or +91-9876543210, mail rajan@gmail.com, Receipt pay_U1FwcZxRUMVUQ4")
    assert "9876" not in t and "@" not in t and "pay_U1" not in t
    assert t.count("[number]") == 2 and "[email]" in t and "[payment id]" in t
    assert ai_summary.mask("fees 2999 kitni hai") == "fees 2999 kitni hai"     # prices stay


def test_transcript_labels_sides_skips_media_and_keeps_newest():
    msgs = [{"direction": "in", "content": "Hi"}, {"direction": "out", "content": "Hello! How can we help?"},
            {"direction": "in", "content": "[image]"}, {"direction": "in", "content": None}]
    assert ai_summary.chat_transcript(msgs) == "Person: Hi\nMalkansview: Hello! How can we help?"
    long = [{"direction": "in", "content": f"msg {i} " + "x" * 200} for i in range(200)]
    t = ai_summary.chat_transcript(long)
    assert len(t) <= ai_summary.MAX_CHAT_CHARS and "msg 199" in t and "msg 0 " not in t


def test_summarize_sends_structured_request(monkeypatch):
    client = FakeClient(_response())
    note = ai_summary.summarize("Person: fees kitni hai? join karna hai", client)
    assert note == NOTE
    req = client.calls[0]
    assert req["model"] == ai_summary.settings.ai_summary_model
    assert req["output_config"]["format"]["schema"] is ai_summary.SCHEMA
    assert req["output_config"]["effort"] == ai_summary.settings.ai_summary_effort
    assert req["fallbacks"] == "default" and req["betas"] == ["server-side-fallback-2026-07-01"]
    assert "<chat>" in req["messages"][0]["content"]


def test_summarize_handles_refusal_and_truncation():
    assert ai_summary.summarize("x", FakeClient(_response(stop="refusal"))) == {"error": "declined", "category": "cyber"}
    assert ai_summary.summarize("x", FakeClient(_response(stop="max_tokens"))) == {"error": "too_long"}
    bad = dict(NOTE, stage="weird")
    assert ai_summary.summarize("x", FakeClient(_response(json.dumps(bad))))["stage"] == "just_browsing"


@pytest.fixture
def fake_repo(monkeypatch):
    saved = []
    monkeypatch.setattr(ai_summary, "settings", dataclasses.replace(ai_summary.settings, anthropic_api_key="k"))
    monkeypatch.setattr(repo, "ai_pending_leads", lambda limit: [{"id": 1, "wa_id": "w", "phone10": "9876543210"},
                                                                 {"id": 2, "wa_id": None, "phone10": "9000000000"}])
    monkeypatch.setattr(repo, "ai_chat_messages", lambda lead: [] if lead["id"] == 2 else
                        [{"direction": "in", "content": "fees kitni hai"}])
    monkeypatch.setattr(repo, "save_ai_summary", lambda lid, note, model, at: saved.append((lid, note)))
    return saved


def test_run_batch_saves_notes_and_marks_empty_chats(fake_repo):
    res = ai_summary.run_batch(client=FakeClient(_response()))
    assert res == {"ran": True, "summarised": 1, "failed": 1, "pending_seen": 2}
    assert fake_repo == [(1, NOTE), (2, {"error": "no_text"})]


def test_permanent_error_is_marked_but_temporary_error_pauses(fake_repo, monkeypatch):
    res = ai_summary.run_batch(client=FakeClient(error=ValueError("bad json")))
    assert fake_repo[0] == (1, {"error": "ValueError"}) and res["failed"] == 2
    fake_repo.clear()
    monkeypatch.setattr(ai_summary, "_temporary", lambda exc: True)
    res = ai_summary.run_batch(client=FakeClient(error=RuntimeError("rate limited")))
    assert res["paused"] == "RuntimeError" and fake_repo == []          # nothing marked: retried next minute


def test_not_configured_does_nothing(monkeypatch):
    monkeypatch.setattr(ai_summary, "settings", dataclasses.replace(ai_summary.settings, anthropic_api_key=""))
    assert ai_summary.run_batch() == {"ran": False, "reason": "ANTHROPIC_API_KEY is not set"}


def test_cron_endpoint_checks_secret(monkeypatch):
    from fastapi.testclient import TestClient

    from app import db, main

    monkeypatch.setattr(db, "is_configured", lambda: True)
    monkeypatch.setattr(repo, "backfill_cron_secret", lambda: "s")
    monkeypatch.setattr(ai_summary, "run_batch", lambda: {"ran": True, "summarised": 3})
    c = TestClient(main.app)
    assert c.post("/api/cron/ai-summaries", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert c.post("/api/cron/ai-summaries", headers={"Authorization": "Bearer s"}).json()["summarised"] == 3


def test_ai_stage_is_a_voter():
    s = weak.LeadSignals(features={}, intent="sales", extra={"ai_stage": "trying_to_pay"})
    assert weak.lf_ai_reader(s) == weak.BUY
    assert weak.lf_ai_reader(dataclasses.replace(s, extra={"ai_stage": "existing_customer"})) == weak.NOT
    assert weak.lf_ai_reader(dataclasses.replace(s, extra={"ai_stage": "interested"})) == weak.ABSTAIN
    assert weak.lf_ai_reader(dataclasses.replace(s, extra={})) == weak.ABSTAIN
