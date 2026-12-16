"""The scoring job: sync bot users -> leads, score every chat, write results back.

Works on an always-on server (timer in main.py) and on serverless hosts like Vercel
(cron endpoint + automatic refresh when the data is older than STALE_MINUTES).
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from . import repo, weak
from .config import settings
from .model import LeadModel, TrainingExample
from .nlp import ChatInput, ScoreResult, score_chat, temperature_for

log = logging.getLogger(__name__)

LOCK = "lead_scoring"
model = LeadModel()
_model_lock = threading.Lock()
_model_checked_at = 0.0
last_run: dict = {}


def sync_model() -> None:
    """Load the newest trained model from the database if another instance trained one."""
    global _model_checked_at
    if time.time() - _model_checked_at < 60:
        return
    with _model_lock:
        _model_checked_at = time.time()
        try:
            latest = repo.latest_model_version()
            if latest is None and model.ready:
                # The model was deleted (rollback): go back to rules only on every instance
                log.warning("No model in the database any more - scoring with NLP rules only")
                model.impl, model.meta = None, {}
            elif latest and latest != (model.version if model.ready else None):
                stored = repo.load_latest_model()
                if stored:
                    model.load_bytes(stored[1])
        except Exception:
            log.exception("Could not check for a newer model - keeping the current one")


def _chat_input(row: dict, now: datetime) -> ChatInput:
    return ChatInput(
        messages=list(row["texts"] or []),
        inbound_count=row["inbound"] or 0,
        last_message_at=row["last_message_at"],
        bot_temperature=row["bot_temperature"],
        bot_lead_status=row["bot_lead_status"],
        bot_capital=row["bot_capital"],
        callback_requests=row["callbacks"] or 0,
        is_student=row["is_student"],
        course_interest=row["course_interest"],
        now=now,
    )


def _signals(row: dict, res: ScoreResult) -> weak.LeadSignals:
    return weak.LeadSignals(features=res.features, intent=res.intent, bot_temperature=row["bot_temperature"],
                            manual_temperature=row["manual_temperature"], status=row["status"],
                            team_label=row.get("team_label"), is_student=bool(row["is_student"]),
                            extra={"ai_stage": row.get("ai_stage")})


def score_all() -> dict:
    """Refresh + score every lead. Only one instance runs it at a time (lease lock in the DB)."""
    if not repo.acquire_job_lock(LOCK):
        return {"skipped": "A scoring run is already in progress"}
    started = time.time()
    try:
        sync_model()
        refreshed = repo.refresh_leads()
        rows = repo.scoring_inputs()
        now = datetime.now(timezone.utc)
        results: list[tuple[dict, ScoreResult]] = [(r, score_chat(_chat_input(r, now))) for r in rows]

        # Blend in the ML model for leads that have a conversation
        scorable = [(r, s) for r, s in results if s.score is not None]
        probs = model.predict_proba(["\n".join(r["texts"] or []) for r, _ in scorable],
                                    [s.features for _, s in scorable]) if model.ready else []
        buy_prob: dict[int, float] = {}
        for (row, res), p in zip(scorable, probs):
            buy_prob[row["id"]] = round(p, 4)
            apply_ml(res, p)

        version = model.version if model.ready else "nlp-rules-v1"
        payload = [{"id": r["id"], **s.as_dict(), "model": version, "buy_probability": buy_prob.get(r["id"])}
                   for r, s in results]
        written = repo.apply_scores(payload)
        try:
            calls = repo.refresh_calls()          # new "call me" chats -> Calls page
        except Exception:
            log.exception("Refreshing the call list failed")
            calls = None
        temps = {t: sum(1 for _, s in results if s.temperature == t) for t in ("hot", "warm", "cold")}
        last_run.clear()
        last_run.update({"at": now.isoformat(), "seconds": round(time.time() - started, 2), "scored": written,
                         "model": version, "temperatures": temps, "refresh": refreshed, "calls": calls})
        log.info("Scoring run: %s", last_run)
        return dict(last_run)
    finally:
        repo.release_job_lock(LOCK)


def ml_points(p: float) -> int:
    """The AI nudges the rules score by at most +/- ML_MAX_POINTS: 50% -> 0, 100% -> +max, 0% -> -max.
    The rules keep their meaning (hot = ready to buy); the AI can lift a lead near the line, or
    push down one the rules over-rate, but "asked about fees" alone can't become hot."""
    return int(round(settings.ml_max_points * (2 * p - 1)))


def apply_ml(res: ScoreResult, p: float) -> None:
    nlp_score = res.score
    pts = ml_points(p)
    if res.intent in ("support", "refund", "complaint"):
        pts = min(pts, 0)                      # the AI may never promote a customer chat
    res.score = int(max(0, min(100, nlp_score + pts)))
    res.temperature = temperature_for(res.score)
    res.reasons.insert(0, {"signal": "ml_model", "points": pts,
                           "label": f"AI model: {p:.0%} chance this is a real buyer (rules score {nlp_score})"})


def ensure_fresh() -> dict | None:
    """Re-score when a lead is new / has chatted since its last score (the database adds new
    WhatsApp leads every minute), or when the scores are older than STALE_MINUTES."""
    if settings.stale_minutes <= 0:
        return None
    state = repo.score_freshness()
    last = state["last"]
    if state["pending"] or last is None or datetime.now(timezone.utc) - last > timedelta(minutes=settings.stale_minutes):
        return score_all()
    return None


def train_model() -> dict:
    """Weak supervision -> labels for every chat -> compare models -> keep the best (see weak.py, model.py)."""
    rows = [r for r in repo.scoring_inputs() if r["texts"]]
    now = datetime.now(timezone.utc)
    scored = [(r, score_chat(_chat_input(r, now))) for r in rows]
    signals = [_signals(r, res) for r, res in scored]
    lm = weak.fit_label_model(signals)
    examples = [TrainingExample(text="\n".join(scored[i][0]["texts"]), features=scored[i][1].features,
                                label=label, weight=w, gold=weak.gold_label(signals[i]) is not None)
                for i, label, w in weak.training_targets(lm, signals)]
    label_model = {"voters": [{"name": n, "label": lbl, "coverage": lm.coverage[n], "accuracy": lm.accuracies[n]}
                              for n, lbl, _ in weak.LABELING_FUNCTIONS],
                   "prior": lm.prior, "chats": len(rows), "known_outcomes": lm.n_gold,
                   "customer_chats": lm.n_rule}
    problems = lm.problems()
    if problems:
        # Safety check: never put a model trained on unreliable labels live
        log.warning("Not deploying a new model - label model looks unreliable: %s", problems)
        return {"trained": False, "label_model": label_model, "problems": problems,
                "message": "Not deployed: the training labels look unreliable (" + "; ".join(problems)
                           + "). Scoring keeps the current model / rules."}
    candidate = LeadModel()
    result = candidate.train(examples, extra_meta={"label_model": label_model})
    if result.get("trained"):
        # Safety check 2: compare hot leads with and without the model before it goes live
        impact = hot_impact(candidate, scored)
        result["impact"] = impact
        candidate.meta["impact"] = impact
        if impact["hot_with_model"] > max(2 * impact["hot_rules"], impact["hot_rules"] + 0.05 * impact["leads"]):
            log.warning("Not deploying a new model - it would inflate hot leads: %s", impact)
            return {**result, "trained": False, "label_model": label_model,
                    "message": f"Not deployed: it would make {impact['hot_with_model']} new leads hot instead of "
                               f"{impact['hot_rules']} with the rules. Scoring keeps the current model / rules."}
        repo.save_model(candidate.version, candidate.meta, candidate.to_bytes())
        with _model_lock:
            model.load_bytes(candidate.to_bytes())
    else:
        result["label_model"] = label_model
    return result


def hot_impact(candidate: LeadModel, scored: list[tuple[dict, ScoreResult]]) -> dict:
    """How many new leads (not students, not customer chats) would be hot with vs without the model."""
    leads = [(r, res) for r, res in scored
             if res.score is not None and not r["is_student"] and res.intent not in ("support", "refund", "complaint")]
    probs = candidate.predict_proba(["\n".join(r["texts"] or []) for r, _ in leads], [res.features for _, res in leads])
    hot_rules = sum(1 for _, res in leads if res.temperature == "hot")
    hot_model = 0
    for (_, res), p in zip(leads, probs):
        copy = ScoreResult(res.score, res.temperature, res.intent, [], res.detected_programs, res.features)
        apply_ml(copy, p)
        hot_model += copy.temperature == "hot"
    return {"leads": len(leads), "hot_rules": hot_rules, "hot_with_model": hot_model}


def maybe_retrain(max_age_hours: float = 20) -> dict | None:
    """Nightly: retrain when the newest model is older than max_age_hours (new chats, new outcomes)."""
    sync_model()
    trained = model.meta.get("trained_at") if model.ready else None
    if trained:
        age = datetime.now(timezone.utc) - datetime.strptime(trained, "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
        if age < timedelta(hours=max_age_hours):
            return None
    return train_model()


def model_info() -> dict:
    return {"ready": model.ready, "version": model.version if model.ready else "nlp-rules-v1",
            "ml_max_points": settings.ml_max_points, "meta": model.meta, "last_run": last_run}
