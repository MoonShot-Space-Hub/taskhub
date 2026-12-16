import { useEffect, useState } from "react";
import { api } from "../api";
import type { LabelModelInfo, ModelInfo, ModelMeta } from "../types";
import { Card, ErrorNote, ago, fmt } from "../ui";

interface TrainResult extends ModelMeta {
  trained: boolean;
  message?: string;
}

const CANDIDATE_LABEL: Record<string, string> = {
  text_logreg: "Chat text + signals (logistic regression)",
  signals_gbm: "Signals only (gradient-boosted trees)",
  blend: "Blend of both",
};
const pct = (v: number | undefined | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

function Voters({ lm }: { lm: LabelModelInfo }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-ink-2 border-b border-line">
          <tr>
            <th className="font-medium px-2 py-1.5">Signal ("voter")</th>
            <th className="font-medium px-2 py-1.5 text-right" title="Share of chats where this signal votes">Votes on</th>
            <th className="font-medium px-2 py-1.5 text-right" title="How often its vote agrees with the final labels">Agrees</th>
          </tr>
        </thead>
        <tbody>
          {lm.voters.map((v) => (
            <tr key={v.name} className="border-b border-line last:border-0">
              <td className="px-2 py-1.5">{v.label}</td>
              <td className="px-2 py-1.5 text-right tabular">{pct(v.coverage)}</td>
              <td className="px-2 py-1.5 text-right tabular">{v.coverage ? pct(v.accuracy) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted mt-2">
        {fmt(lm.chats)} chats · {fmt(lm.known_outcomes)} known outcomes (bought, team rating, 👍/👎) · about {pct(lm.prior)} look like real buyers.
      </p>
    </div>
  );
}

export default function ModelPage() {
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [result, setResult] = useState<TrainResult | null>(null);
  const [busy, setBusy] = useState<"train" | "score" | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = () => api.get<ModelInfo>("/api/model").then(setInfo).catch(setError);
  useEffect(() => {
    load();
  }, []);

  async function run(kind: "train" | "score") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "train") setResult(await api.post<TrainResult>("/api/model/train"));
      else await api.post("/api/scoring/run");
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  const meta: ModelMeta = (result?.trained ? result : info?.meta) ?? {};
  const lm = meta.label_model ?? result?.label_model;
  const realOutcomes = meta.selected_by === "gold_auc";

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <header>
        <h1 className="text-2xl font-semibold">AI scoring</h1>
        <p className="text-sm text-ink-2">How leads get their hot / warm / cold rating and their "AI chance to buy".</p>
      </header>
      <ErrorNote error={error} />

      <Card title="Current model">
        {!info ? <p className="text-ink-2">Loading…</p> : (
          <div className="grid sm:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-muted text-xs">Scoring with</div>
              <div className="font-medium">
                {info.ready ? `Rules + AI adjustment (up to ±${info.ml_max_points} points)` : "NLP rules only"}
              </div>
              {info.ready && meta.chosen && <div className="text-xs text-ink-2">{CANDIDATE_LABEL[meta.chosen] ?? meta.chosen}</div>}
            </div>
            <div>
              <div className="text-muted text-xs">Last scoring run</div>
              <div className="font-medium">{info.last_run.at ? `${ago(info.last_run.at)} · ${fmt(info.last_run.scored)} leads` : "Not since the server started"}</div>
            </div>
            <div>
              <div className="text-muted text-xs">Model trained</div>
              <div className="font-medium">
                {meta.n_examples ? `${fmt(meta.n_examples)} chats (${fmt(meta.n_gold)} real outcomes)` : "Not trained yet"}
              </div>
              <div className="text-xs text-ink-2">Retrains automatically every night</div>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-3 mt-4">
          <button className="btn btn-primary" onClick={() => run("score")} disabled={busy !== null}>{busy === "score" ? "Scoring…" : "Re-score all leads"}</button>
          <button className="btn" onClick={() => run("train")} disabled={busy !== null}>{busy === "train" ? "Training…" : "Train AI model now"}</button>
        </div>
        {result && (
          <p className="text-sm mt-3" role="status">
            {result.trained ? `Model trained on ${fmt(result.n_examples)} chats. All leads were re-scored.` : result.message}
          </p>
        )}
      </Card>

      {meta.candidates && (
        <Card title="Models compared">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-ink-2 border-b border-line">
                <tr>
                  <th className="font-medium px-2 py-1.5">Model</th>
                  <th className="font-medium px-2 py-1.5 text-right" title="Area under the ROC curve on chats the model did not see (agreement with the combined labels)">Agreement (AUC)</th>
                  <th className="font-medium px-2 py-1.5 text-right" title="Ranking of real outcomes only (bought / team rating / 👍👎)">Real outcomes (AUC)</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(meta.candidates).map(([name, r]) => (
                  <tr key={name} className="border-b border-line last:border-0">
                    <td className="px-2 py-1.5">{CANDIDATE_LABEL[name] ?? name}{name === meta.chosen && <span className="ml-2 text-xs font-semibold">✓ in use</span>}</td>
                    <td className="px-2 py-1.5 text-right tabular">{r.auc.toFixed(2)}</td>
                    <td className="px-2 py-1.5 text-right tabular">{r.gold_auc != null ? r.gold_auc.toFixed(2) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-2 mt-2">
            {realOutcomes
              ? "Chosen by how well it ranks real buyers it did not see (5-fold cross-validation)."
              : "Not enough real outcomes yet (need 10+), so the blend is used. \"Agreement\" only shows how closely each model follows the combined signals – it becomes a real accuracy number once the team marks leads 👍 / 👎 and purchases come in."}
          </p>
        </Card>
      )}

      {lm && (
        <Card title="What the AI learns from">
          <p className="text-sm text-ink-2 mb-3">
            Each signal below "votes" real buyer or not on every chat. The AI works out how much to trust each one from where they agree,
            and combines them into a label for every chat (weak supervision, as in the open-source Snorkel project). Known outcomes always win.
          </p>
          <Voters lm={lm} />
        </Card>
      )}

      <Card title="How it works">
        <ol className="list-decimal pl-5 text-sm flex flex-col gap-2 text-ink-2">
          <li><b className="text-ink">Intent (NLP).</b> Each chat is read in English, Hinglish and Hindi. People who already paid, or ask for a link, recording or refund, are customers – tagged Customer / support, not leads.</li>
          <li><b className="text-ink">Buying signals (NLP).</b> Asking fees, wanting to join, trying to pay, mentioning capital, asking for a call and recent activity add points; "no money", "not interested", wanting it free or "fraud" remove points. Every point is listed under "Why this score".</li>
          <li><b className="text-ink">Labels without waiting (weak supervision).</b> The signals, the old AI bot's ratings and every known outcome are combined into a buyer / not-buyer label for each chat, so the AI can learn from all chats today.</li>
          <li><b className="text-ink">AI model.</b> Three models are trained and compared on chats they did not see. The text model reads the actual words, so it can spot buyers who use phrasing the rules don't know. Its "chance to buy" nudges the rules score by up to ±12 points – it never replaces the rules. A new model that would inflate hot leads is not deployed.</li>
          <li><b className="text-ink">Gets better with feedback.</b> Mark leads 👍 Real lead / 👎 Not a lead, set Converted / Lost, or rate them. Purchases are matched automatically. The model retrains every night; with 10+ real outcomes it picks the model that ranks real buyers best.</li>
          <li><b className="text-ink">Rating.</b> 65+ is Hot, 40–64 Warm, below 40 Cold. Customer / support chats are never rated above Cold.</li>
        </ol>
      </Card>
    </div>
  );
}
