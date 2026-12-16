"""Weak supervision: turn many noisy signals into training labels (Snorkel-style).

We have hundreds of chats but almost no known outcomes. So instead of waiting for labels,
several *labeling functions* each look at a chat and vote "real buyer" (1), "not a buyer" (0)
or abstain (-1). A small label model (Dawid-Skene, fitted with EM) learns how accurate each
voter is from where they agree and disagree, and combines the votes into a probability
per chat. Known outcomes (bought, team rating, Real lead / Not a lead) override the vote.

Reference: Ratner et al., "Snorkel: Rapid Training Data Creation with Weak Supervision"
(VLDB 2018, github.com/snorkel-team/snorkel). This is a small numpy re-implementation so the
API stays inside Vercel's size limit.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable

import numpy as np

BUY, NOT, ABSTAIN = 1, 0, -1
CUSTOMER_INTENTS = ("support", "refund", "complaint")


@dataclass
class LeadSignals:
    """What the voters can look at for one lead."""
    features: dict[str, float]
    intent: str | None
    bot_temperature: str | None = None
    manual_temperature: str | None = None
    status: str | None = None
    team_label: str | None = None
    is_student: bool = False
    extra: dict = field(default_factory=dict)


def _f(s: LeadSignals, name: str) -> float:
    return float(s.features.get(name, 0.0))


# --- Labeling functions (voters) ---------------------------------------------------------------
# Each returns BUY, NOT or ABSTAIN. Keep them simple and independent-ish; the label model
# works out which ones to trust.
def lf_wants_to_pay_or_join(s):
    return BUY if _f(s, "payment_intent") > 0 or _f(s, "payment_trouble") > 0 or _f(s, "join_intent") > 0 else ABSTAIN


def lf_asked_price_or_dates(s):
    return BUY if _f(s, "price_inquiry") > 0 or _f(s, "schedule_inquiry") > 0 else ABSTAIN


def lf_asked_for_call(s):
    return BUY if _f(s, "callback_request") > 0 or _f(s, "callback_points") > 0 else ABSTAIN


def lf_has_capital(s):
    cap = _f(s, "capital_points")
    return BUY if cap >= 8 else NOT if cap < 0 else ABSTAIN


def lf_said_no(s):
    return NOT if _f(s, "not_interested") < 0 or _f(s, "no_money") < 0 or _f(s, "distrust") < 0 else ABSTAIN


def lf_wants_free_or_minor(s):
    return NOT if _f(s, "price_objection") < 0 or _f(s, "minor") < 0 else ABSTAIN


def lf_existing_customer_chat(s):
    return NOT if s.intent in CUSTOMER_INTENTS else ABSTAIN


def lf_no_buying_words(s):
    return NOT if s.intent == "other" else ABSTAIN


def lf_gone_quiet(s):
    return NOT if _f(s, "days_since_last") > 30 else ABSTAIN


def lf_engaged_and_recent(s):
    engaged = _f(s, "inbound_count_log") >= math.log1p(4)
    return BUY if engaged and _f(s, "days_since_last") <= 7 and s.intent == "sales" else ABSTAIN


def lf_ai_bot_rating(s):
    bt = (s.bot_temperature or "").lower()
    return BUY if bt == "hot" else NOT if bt == "cold" else ABSTAIN


def lf_ai_reader(s):
    """Claude's read of the whole chat (ai_summary.py). Plain interest is left to the other voters."""
    stage = s.extra.get("ai_stage")
    if stage in ("ready_to_buy", "trying_to_pay"):
        return BUY
    if stage in ("existing_customer", "not_interested", "spam_or_unrelated"):
        return NOT
    return ABSTAIN


LABELING_FUNCTIONS: list[tuple[str, str, Callable[[LeadSignals], int]]] = [
    ("wants_to_pay_or_join", "Wants to pay / join (or payment failing)", lf_wants_to_pay_or_join),
    ("asked_price_or_dates", "Asked fees or dates", lf_asked_price_or_dates),
    ("asked_for_call", "Asked for a call", lf_asked_for_call),
    ("has_capital", "Capital mentioned (high = yes, very low = no)", lf_has_capital),
    ("said_no", "Not interested / no money / thinks it's fake", lf_said_no),
    ("wants_free_or_minor", "Wants it free / under 18", lf_wants_free_or_minor),
    ("no_buying_words", "Chat with no buying words", lf_no_buying_words),
    ("gone_quiet", "No message for 30+ days", lf_gone_quiet),
    ("engaged_and_recent", "Several messages this week, sales chat", lf_engaged_and_recent),
    ("ai_bot_rating", "Old WhatsApp AI bot's hot/cold rating", lf_ai_bot_rating),
    ("ai_reader", "Claude's read of the chat (ready / trying to pay vs customer / not interested)", lf_ai_reader),
]


def gold_label(s: LeadSignals) -> int | None:
    """Known outcomes always win over the voters."""
    if s.team_label == "good" or s.status == "converted" or s.manual_temperature in ("hot", "warm"):
        return BUY
    if s.team_label == "bad" or s.status == "lost" or s.manual_temperature == "cold":
        return NOT
    return None


def rule_label(s: LeadSignals) -> int | None:
    """True by definition, so not left to a vote: a chat from an existing customer (already paid /
    registered / asking for help) is not a new buyer lead. As a voter it could be learned backwards
    (customers also ask about fees and dates), which happened on the first real training run."""
    return NOT if s.intent in CUSTOMER_INTENTS else None


def vote_matrix(signals: list[LeadSignals]) -> np.ndarray:
    return np.array([[fn(s) for _, _, fn in LABELING_FUNCTIONS] for s in signals], dtype=int).reshape(
        len(signals), len(LABELING_FUNCTIONS))


@dataclass
class LabelModelResult:
    probs: np.ndarray                 # P(real buyer) per lead (NaN when no voter and no gold)
    accuracies: dict[str, float]      # estimated accuracy per voter
    coverage: dict[str, float]        # share of leads each voter labels
    prior: float                      # estimated share of real buyers among covered prospects
    n_gold: int
    n_rule: int = 0                   # customer chats fixed as "not a new buyer"

    def problems(self) -> list[str]:
        """Reasons not to trust these labels (the model is then not deployed)."""
        out = []
        if self.prior > 0.5:
            out.append(f"it thinks {self.prior:.0%} of chats are real buyers (expected well under half)")
        for name, cov in self.coverage.items():
            if cov >= 0.05 and self.accuracies.get(name, 1.0) < 0.5:
                out.append(f'signal "{name}" mostly disagrees with the labels ({self.accuracies[name]:.0%})')
        return out


def fit_label_model(signals: list[LeadSignals], iterations: int = 200) -> LabelModelResult:
    """Dawid-Skene label model fitted by EM, with Snorkel's class-conditional voter model:
    for every voter j and true class y we learn P(vote = BUY / NOT / abstain | y). This copes with
    one-sided voters (a "wants to join" voter only ever votes BUY), which a single accuracy per
    voter cannot. Starts from the majority vote; known outcomes are fixed."""
    votes = vote_matrix(signals)
    n, m = votes.shape
    names = [name for name, _, _ in LABELING_FUNCTIONS]
    gold = np.array([(-1 if (g := gold_label(s)) is None else g) for s in signals], dtype=int)
    rule = np.array([(-1 if (r := rule_label(s)) is None else r) for s in signals], dtype=int)
    rule[gold != -1] = -1                                   # a known outcome beats the rule
    fixed = np.where(gold != -1, gold, rule)
    covered = (votes != ABSTAIN).any(axis=1) | (fixed != -1)
    if n == 0:
        return LabelModelResult(np.array([]), {k: 0.0 for k in names}, {k: 0.0 for k in names}, 0.0, 0)
    # Voter behaviour is learned on prospects only: customer chats would teach "asked fees = not a buyer"
    learn = covered & (rule == -1)

    # one-hot of each vote: index 0 = NOT, 1 = BUY, 2 = abstain
    onehot = np.zeros((n, m, 3))
    for v, k in ((NOT, 0), (BUY, 1), (ABSTAIN, 2)):
        onehot[:, :, k] = votes == v

    # Initialise with the majority vote (ties -> 0.5)
    buy_votes, not_votes = (votes == BUY).sum(axis=1), (votes == NOT).sum(axis=1)
    p = np.where(buy_votes + not_votes > 0, (buy_votes + 0.5) / (buy_votes + not_votes + 1.0), 0.5)
    p[fixed == BUY], p[fixed == NOT] = 1.0, 0.0
    w = learn.astype(float)                    # uncovered leads and customer chats don't shape the voters

    for _ in range(iterations):
        # M-step: class prior and P(vote | class) per voter, with add-one smoothing
        prior = float(np.clip((p * w).sum() / max(w.sum(), 1.0), 0.02, 0.98))
        r1, r0 = (p * w)[:, None, None], ((1 - p) * w)[:, None, None]
        theta1 = (onehot * r1).sum(axis=0) + 1.0
        theta0 = (onehot * r0).sum(axis=0) + 1.0
        theta1 /= theta1.sum(axis=1, keepdims=True)
        theta0 /= theta0.sum(axis=1, keepdims=True)
        # Better than random (Snorkel's assumption): a BUY vote may not be more likely for
        # non-buyers, nor a NOT vote for buyers. If the data says so, the voter is made neutral
        # for that vote instead of being read backwards.
        for k in (0, 1):                       # 0 = NOT vote, 1 = BUY vote
            right, wrong = (theta1, theta0) if k == 1 else (theta0, theta1)
            flipped = right[:, k] < wrong[:, k]
            mean = (right[flipped, k] + wrong[flipped, k]) / 2
            right[flipped, k], wrong[flipped, k] = mean, mean
        for th in (theta1, theta0):
            th[:, 2] = np.clip(1 - th[:, 0] - th[:, 1], 1e-6, None)
        # E-step: posterior P(buyer | votes)
        ll1 = (onehot * np.log(theta1)[None]).sum(axis=(1, 2)) + math.log(prior)
        ll0 = (onehot * np.log(theta0)[None]).sum(axis=(1, 2)) + math.log(1 - prior)
        p_new = 1 / (1 + np.exp(np.clip(ll0 - ll1, -30, 30)))
        p_new[fixed == BUY], p_new[fixed == NOT] = 1.0, 0.0
        done = np.max(np.abs(p_new - p)) < 1e-6
        p = p_new
        if done:
            break

    # Report: how often each voter's vote agrees with the final labels, and how often it votes
    accuracies, coverage = {}, {}
    for j, name in enumerate(names):
        fired = (votes[:, j] != ABSTAIN) & learn          # measured on prospects
        coverage[name] = round(float(fired.sum() / max(learn.sum(), 1)), 3)
        if fired.any():
            agree = np.where(votes[fired, j] == BUY, p[fired], 1 - p[fired])
            accuracies[name] = round(float(agree.mean()), 3)
        else:
            accuracies[name] = 0.0
    p = p.astype(float)
    p[~covered] = np.nan
    return LabelModelResult(probs=p, accuracies=accuracies, coverage=coverage,
                            prior=round(prior, 3), n_gold=int((gold != -1).sum()), n_rule=int((rule != -1).sum()))


def training_targets(result: LabelModelResult, signals: list[LeadSignals],
                     min_confidence: float = 0.2) -> list[tuple[int, int, float]]:
    """(index, label, weight) for leads confident enough to train on. Gold rows weigh 3."""
    out = []
    for i, (p, s) in enumerate(zip(result.probs, signals)):
        if np.isnan(p):
            continue
        g = gold_label(s)
        if g is not None:
            out.append((i, g, 3.0))
            continue
        if rule_label(s) is not None:
            out.append((i, NOT, 1.0))                  # customer chat: not a new buyer
            continue
        conf = abs(2 * p - 1)
        if conf >= min_confidence:
            out.append((i, int(p >= 0.5), float(conf)))
    return out
