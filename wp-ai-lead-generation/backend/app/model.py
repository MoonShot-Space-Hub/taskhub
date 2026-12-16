"""Lead model: probability that a chat is a real buying lead.

Training labels come from weak supervision (``weak.py``): the NLP signals, the old AI bot's
ratings and every known outcome (purchase, team rating, Real lead / Not a lead) are combined
into one probability per chat, so the model can train on hundreds of chats today instead of
waiting for 30+ team ratings. Known outcomes count 3x and always override the voters.

Three candidates are trained and compared with 5-fold cross-validation on chats they did not
see. With 10+ real outcomes the one that ranks real buyers best is kept; before that the blend
is used (agreement with weak labels would just reward copying the rules):
  * ``text_logreg``   - logistic regression on TF-IDF character n-grams (2-5) + NLP signals.
                        Character n-grams cope with Hinglish spelling ("sikhna", "seekhna").
  * ``signals_gbm``   - gradient-boosted trees (sklearn HistGradientBoosting) on the NLP signals.
  * ``blend``         - average of the two.
The text model is what lets the AI spot buyers who use words the rules don't know.
"""
from __future__ import annotations

import io
import logging
from dataclasses import dataclass
from datetime import datetime, timezone

import joblib
import numpy as np
from scipy.sparse import csr_matrix, hstack
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.preprocessing import StandardScaler

from .nlp import FEATURE_NAMES

log = logging.getLogger(__name__)

MIN_EXAMPLES = 40          # with weak labels this is reached on day one
MIN_PER_CLASS = 8
CANDIDATES = ("text_logreg", "signals_gbm", "blend")


@dataclass
class TrainingExample:
    text: str
    features: dict[str, float]
    label: int                 # 1 = real buyer, 0 = not
    weight: float = 1.0
    gold: bool = False         # a known outcome, not a weak label


def _numeric(features: list[dict[str, float]]) -> np.ndarray:
    return np.array([[float(f.get(n, 0.0)) for n in FEATURE_NAMES] for f in features], dtype=float)


class _TextLogReg:
    def fit(self, texts, feats, y, w):
        self.vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=2, max_features=30000,
                                   sublinear_tf=True, lowercase=True)
        self.scaler = StandardScaler()
        x = hstack([self.vec.fit_transform(texts), csr_matrix(self.scaler.fit_transform(_numeric(feats)))]).tocsr()
        self.clf = LogisticRegression(max_iter=3000, class_weight="balanced", C=1.0).fit(x, y, sample_weight=w)
        return self

    def proba(self, texts, feats):
        x = hstack([self.vec.transform(texts), csr_matrix(self.scaler.transform(_numeric(feats)))]).tocsr()
        return self.clf.predict_proba(x)[:, list(self.clf.classes_).index(1)]


class _SignalsGBM:
    def fit(self, texts, feats, y, w):
        self.clf = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.08, max_leaf_nodes=15,
                                                  l2_regularization=1.0, class_weight="balanced", random_state=42)
        self.clf.fit(_numeric(feats), y, sample_weight=w)
        return self

    def proba(self, texts, feats):
        return self.clf.predict_proba(_numeric(feats))[:, list(self.clf.classes_).index(1)]


class _Blend:
    def fit(self, texts, feats, y, w):
        self.parts = [_TextLogReg().fit(texts, feats, y, w), _SignalsGBM().fit(texts, feats, y, w)]
        return self

    def proba(self, texts, feats):
        return np.mean([p.proba(texts, feats) for p in self.parts], axis=0)


_BUILDERS = {"text_logreg": _TextLogReg, "signals_gbm": _SignalsGBM, "blend": _Blend}


class LeadModel:
    """In-memory model. Persistence via ``to_bytes`` / ``load_bytes`` (stored in ``lead_models``,
    so serverless hosts without a disk work too)."""

    def __init__(self):
        self.impl = None
        self.meta: dict = {}

    @property
    def ready(self) -> bool:
        return self.impl is not None

    @property
    def version(self) -> str:
        return f"ml-{self.meta.get('trained_at', 'none')}"

    def to_bytes(self) -> bytes:
        buf = io.BytesIO()
        joblib.dump({"kind": "buyer-v2", "impl": self.impl, "meta": self.meta}, buf, compress=3)
        return buf.getvalue()

    def load_bytes(self, blob: bytes) -> bool:
        try:
            bundle = joblib.load(io.BytesIO(blob))
            if bundle.get("kind") != "buyer-v2":
                log.info("Ignoring a model saved in an older format")
                return False
            self.impl, self.meta = bundle["impl"], bundle["meta"]
            log.info("Loaded lead model %s (%s)", self.version, self.meta.get("chosen"))
            return True
        except Exception:      # a corrupt/old model must never take the API down
            log.exception("Could not load stored model - using NLP rules only")
            return False

    def train(self, examples: list[TrainingExample], extra_meta: dict | None = None) -> dict:
        y = np.array([e.label for e in examples], dtype=int)
        counts = {"buyer": int((y == 1).sum()), "not_buyer": int((y == 0).sum())}
        if len(examples) < MIN_EXAMPLES or min(counts.values()) < MIN_PER_CLASS:
            return {"trained": False, "label_counts": counts,
                    "message": f"Need at least {MIN_EXAMPLES} labelled chats with {MIN_PER_CLASS}+ of each kind "
                               f"(have {counts['buyer']} buyers, {counts['not_buyer']} not)."}
        texts = [e.text for e in examples]
        feats = [e.features for e in examples]
        w = np.array([e.weight for e in examples])
        gold = np.array([e.gold for e in examples])

        # Compare candidates on held-out folds (honest: each chat is scored by a model that never saw it)
        folds = StratifiedKFold(n_splits=min(5, min(counts.values())), shuffle=True, random_state=42)
        oof = {name: np.zeros(len(y)) for name in CANDIDATES}
        for train_idx, test_idx in folds.split(texts, y):
            tr_t, te_t = [texts[i] for i in train_idx], [texts[i] for i in test_idx]
            tr_f, te_f = [feats[i] for i in train_idx], [feats[i] for i in test_idx]
            for name in CANDIDATES:
                try:
                    m = _BUILDERS[name]().fit(tr_t, tr_f, y[train_idx], w[train_idx])
                    oof[name][test_idx] = m.proba(te_t, te_f)
                except ValueError:          # e.g. too few docs for min_df in a tiny fold
                    oof[name][test_idx] = 0.5
        results = {}
        for name in CANDIDATES:
            r = {"auc": round(float(roc_auc_score(y, oof[name], sample_weight=w)), 3),
                 "avg_precision": round(float(average_precision_score(y, oof[name], sample_weight=w)), 3)}
            if gold.sum() >= 10 and len(set(y[gold])) == 2:      # agreement with real outcomes
                r["gold_auc"] = round(float(roc_auc_score(y[gold], oof[name][gold])), 3)
            results[name] = r
        if all("gold_auc" in r for r in results.values()):
            # Enough real outcomes: keep the model that ranks real buyers best
            key = "gold_auc"
            chosen = max(CANDIDATES, key=lambda n: (results[n]["gold_auc"], results[n]["avg_precision"]))
        else:
            # Only weak labels: "auc" there just measures agreement with the rules, which the
            # signals-only model would always win by copying them. Use the blend (rules + text).
            key = "default: blend until 10+ real outcomes"
            chosen = "blend"

        self.impl = _BUILDERS[chosen]().fit(texts, feats, y, w)
        self.meta = {"trained_at": datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S"),
                     "n_examples": len(examples), "n_gold": int(gold.sum()), "label_counts": counts,
                     "candidates": results, "chosen": chosen, "selected_by": key, **(extra_meta or {})}
        return {"trained": True, **self.meta}

    def predict_proba(self, texts: list[str], features: list[dict[str, float]]) -> list[float]:
        """P(real buyer) per lead."""
        if not self.ready or not texts:
            return []
        return [float(p) for p in self.impl.proba(texts, features)]
