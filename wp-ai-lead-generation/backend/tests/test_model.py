import math

import pytest

import numpy as np

from app import weak
from app.model import MIN_EXAMPLES, LeadModel, TrainingExample
from app.nlp import ChatInput, score_chat

BUYER_CHATS = ["fees kitni hai, mujhe join karna hai", "how to pay for the course", "I want to enroll, call me",
               "payment link bhejo", "course lena hai, emi milega?", "join karna hai abct me, fees?",
               "seat book karni hai", "how much is the fee, i am interested", "payment nahi ho raha, help",
               "please call me, I want to join"]
NOT_CHATS = ["not interested", "paise nahi hai", "free me hoga to batana", "stop messaging", "fraud hai ye",
             "hi", "ok", "meri shaadi kab hogi", "school me padhta hu 15 saal", "itna paisa nahi hai"]


def examples(n_each: int) -> list[TrainingExample]:
    out = []
    for i in range(n_each):
        for label, chats in ((1, BUYER_CHATS), (0, NOT_CHATS)):
            text = chats[i % len(chats)] + f" {i}"
            out.append(TrainingExample(text=text, features=score_chat(ChatInput(messages=[text])).features,
                                       label=label, weight=1.0))
    return out


def test_too_few_examples_does_not_train():
    res = LeadModel().train(examples(5))
    assert res["trained"] is False and len(examples(5)) < MIN_EXAMPLES


def test_trains_compares_candidates_and_round_trips():
    m = LeadModel()
    res = m.train(examples(30))
    assert res["trained"] is True and set(res["candidates"]) == {"text_logreg", "signals_gbm", "blend"}
    assert res["chosen"] == "blend"                     # no real outcomes yet -> blend by design
    assert all(0 <= c["auc"] <= 1 for c in res["candidates"].values())
    texts = ["mujhe course join karna hai fees batao", "not interested, stop"]
    feats = [score_chat(ChatInput(messages=[t])).features for t in texts]
    buyer, not_buyer = m.predict_proba(texts, feats)
    assert buyer > not_buyer
    again = LeadModel()
    assert again.load_bytes(m.to_bytes()) and again.predict_proba(texts, feats)[0] == buyer


def test_real_outcomes_pick_the_best_model():
    ex = examples(30)
    for e in ex[:24]:
        e.gold = True
    res = LeadModel().train(ex)
    assert res["selected_by"] == "gold_auc" and "gold_auc" in res["candidates"][res["chosen"]]


def test_old_format_model_is_ignored_safely():
    import io

    import joblib
    buf = io.BytesIO()
    joblib.dump({"vectorizer": None, "clf": None, "meta": {}}, buf)
    assert LeadModel().load_bytes(buf.getvalue()) is False


# --- weak supervision ---------------------------------------------------------------------------
def _sig(text, **kw):
    r = score_chat(ChatInput(messages=[text], inbound_count=kw.pop("inbound", 1)))
    return weak.LeadSignals(features=r.features, intent=r.intent, **kw)


def test_voters_fire_on_the_right_chats():
    names = [n for n, _, _ in weak.LABELING_FUNCTIONS]
    buyer = dict(zip(names, weak.vote_matrix([_sig("fees kitni hai, mujhe join karna hai, call me")])[0]))
    assert buyer["wants_to_pay_or_join"] == weak.BUY and buyer["asked_for_call"] == weak.BUY
    nope = dict(zip(names, weak.vote_matrix([_sig("not interested, paise nahi hai")])[0]))
    assert nope["said_no"] == weak.NOT
    assert weak.rule_label(_sig("I have paid, send zoom link")) == weak.NOT     # a fixed rule now, not a voter
    assert "existing_customer_chat" not in names


def test_label_model_learns_and_gold_overrides():
    sigs = ([_sig(t) for t in BUYER_CHATS] * 3 + [_sig(t) for t in NOT_CHATS] * 3
            + [_sig("hi", team_label="good"), _sig("join karna hai", status="lost")])
    lm = weak.fit_label_model(sigs)
    p = lm.probs
    assert np.nanmean(p[:30]) > 0.6 and np.nanmean(p[30:60]) < 0.4
    assert p[-2] == 1.0 and p[-1] == 0.0                # known outcomes win
    assert lm.n_gold == 2 and all(0.0 <= a <= 1.0 for a in lm.accuracies.values())
    targets = weak.training_targets(lm, sigs)
    gold_rows = [t for t in targets if t[0] >= 60]
    assert gold_rows == [(60, 1, 3.0), (61, 0, 3.0)]


def test_label_model_handles_no_votes():
    lm = weak.fit_label_model([_sig("ok")])            # only "no buying words" fires
    assert not math.isnan(lm.probs[0]) and lm.probs[0] < 0.5
    assert weak.fit_label_model([]).probs.size == 0


def test_train_model_end_to_end(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from app import repo, scoring

    now = datetime.now(timezone.utc)
    rows = []
    for i in range(30):
        for j, text in enumerate([BUYER_CHATS[i % 10], NOT_CHATS[i % 10], NOT_CHATS[(i + 5) % 10]]):
            rows.append({"id": 3 * i + j, "is_student": False, "status": "new", "manual_temperature": None,
                         "team_label": ("good" if j == 0 else "bad") if i < 3 else None,
                         "bot_temperature": None, "course_interest": None, "message_count": 2,
                         "last_message_at": now - timedelta(days=1), "bot_lead_status": None, "bot_capital": None,
                         "texts": [text, f"msg {i}"], "inbound": 2, "callbacks": 0})
    saved = {}
    monkeypatch.setattr(repo, "scoring_inputs", lambda: rows)
    monkeypatch.setattr(repo, "save_model", lambda v, meta, blob: saved.update(version=v, meta=meta, size=len(blob)))
    monkeypatch.setattr(scoring, "model", LeadModel())
    res = scoring.train_model()
    assert res["trained"] is True and saved["size"] > 0
    lm = res["label_model"]
    assert lm["chats"] == 90 and lm["known_outcomes"] == 9 and len(lm["voters"]) == len(weak.LABELING_FUNCTIONS)
    assert scoring.model.ready
    p_buy, p_not = scoring.model.predict_proba(["mujhe join karna hai fees?", "not interested"],
                                               [score_chat(ChatInput(messages=[t])).features
                                                for t in ("mujhe join karna hai fees?", "not interested")])
    assert p_buy > p_not
    import json
    json.dumps(saved["meta"])                       # stored as JSON in lead_models.meta


def test_customer_chats_cannot_flip_the_labels():
    """Reproduces the first real training run: many customer chats that also ask about fees /
    dates made the old label model read "customer chat" backwards (customers = buyers)."""
    customers = ["I have paid, when is the class? fees receipt sent", "registered for ABCT, session timing kab hai",
                 "payment done, zoom link nahi mila, next class kab", "I have booked my ticket, fees paid, schedule?",
                 "already paid 2999, course details and dates please"]
    prospects = ["fees kitni hai?", "mujhe join karna hai", "how to pay", "call me please", "next batch kab hai?"]
    quiet = ["hi", "ok", "hello", "good morning", "?"]
    sigs = ([_sig(t) for t in customers] * 25 + [_sig(t) for t in prospects] * 6 + [_sig(t) for t in quiet] * 20)
    lm = weak.fit_label_model(sigs)
    assert lm.n_rule == 125 and np.all(lm.probs[:125] == 0.0)            # customers are never buyers
    assert np.nanmean(lm.probs[125:155]) > 0.6                           # prospects asking fees / to join
    assert np.nanmean(lm.probs[155:]) < 0.4                              # "hi" / "ok"
    assert lm.prior <= 0.5 and lm.problems() == []


def test_unreliable_labels_are_not_deployed(monkeypatch):
    from app import repo, scoring

    names = [n for n, _, _ in weak.LABELING_FUNCTIONS]
    lm = weak.LabelModelResult(probs=np.array([1.0]), accuracies={n: (0.1 if n == "asked_price_or_dates" else 0.9) for n in names},
                               coverage={n: 0.3 for n in names}, prior=0.8, n_gold=0)
    assert len(lm.problems()) == 2
    monkeypatch.setattr(weak, "fit_label_model", lambda signals: lm)
    monkeypatch.setattr(repo, "scoring_inputs", lambda: [])
    monkeypatch.setattr(repo, "save_model", lambda *a: pytest.fail("must not save"))
    res = scoring.train_model()
    assert res["trained"] is False and "Not deployed" in res["message"]


def test_deleted_model_is_unloaded(monkeypatch):
    from app import repo, scoring

    m = LeadModel()
    m.train(examples(30))
    monkeypatch.setattr(scoring, "model", m)
    monkeypatch.setattr(scoring, "_model_checked_at", 0.0)
    monkeypatch.setattr(repo, "latest_model_version", lambda: None)
    scoring.sync_model()
    assert not scoring.model.ready


def test_ai_only_nudges_the_rules_score():
    from app import scoring
    from app.nlp import ScoreResult

    mx = scoring.settings.ml_max_points
    assert scoring.ml_points(0.5) == 0 and scoring.ml_points(1.0) == mx and scoring.ml_points(0.0) == -mx
    warm = ScoreResult(52, "warm", "sales", [], [], {})        # "asked fees" -> warm by the rules
    scoring.apply_ml(warm, 0.99)
    assert warm.score == 52 + scoring.ml_points(0.99) and warm.temperature == "warm"   # not lifted to hot
    near = ScoreResult(60, "warm", "sales", [], [], {})
    scoring.apply_ml(near, 0.95)
    assert near.temperature == "hot"                          # near the line: the AI can tip it
    customer = ScoreResult(35, "cold", "support", [], [], {})
    scoring.apply_ml(customer, 0.99)
    assert customer.score == 35 and customer.reasons[0]["points"] == 0   # never promoted


def test_model_that_inflates_hot_leads_is_not_deployed(monkeypatch):
    from app import repo, scoring

    monkeypatch.setattr(scoring, "hot_impact", lambda cand, scored: {"leads": 500, "hot_rules": 30, "hot_with_model": 130})
    monkeypatch.setattr(repo, "save_model", lambda *a: pytest.fail("must not save"))
    now = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)
    rows = [{"id": 3 * i + j, "is_student": False, "status": "new", "manual_temperature": None, "team_label": None,
             "bot_temperature": None, "course_interest": None, "message_count": 2, "last_message_at": now,
             "bot_lead_status": None, "bot_capital": None, "texts": [t, f"m {i}"], "inbound": 2, "callbacks": 0}
            for i in range(30) for j, t in enumerate([BUYER_CHATS[i % 10], NOT_CHATS[i % 10], NOT_CHATS[(i + 5) % 10]])]
    monkeypatch.setattr(repo, "scoring_inputs", lambda: rows)
    res = scoring.train_model()
    assert res["trained"] is False and "130 new leads hot instead of 30" in res["message"]


def test_hot_impact_counts_only_new_leads():
    from app import scoring

    m = LeadModel()
    m.train(examples(30))
    rows = [({"texts": ["mujhe join karna hai, fees?"], "is_student": False}, score_chat(ChatInput(messages=["mujhe join karna hai, fees?"]))),
            ({"texts": ["I have paid, zoom link?"], "is_student": False}, score_chat(ChatInput(messages=["I have paid, zoom link?"]))),
            ({"texts": ["join karna hai"], "is_student": True}, score_chat(ChatInput(messages=["join karna hai"])))]
    impact = scoring.hot_impact(m, rows)
    assert impact["leads"] == 1 and impact["hot_with_model"] >= impact["hot_rules"]
