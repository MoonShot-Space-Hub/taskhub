"use client";

import { FileUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorText } from "@/components/ui/field";
import { previewImportAction, runImportAction, type PreviewResult } from "./actions";

const MAX_BYTES = 1_000_000;

export function ImportFlow() {
  const t = useTranslations("importTeam");
  const tl = useTranslations("levels");
  const te = useTranslations("errors");
  const inputRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Extract<PreviewResult, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();
  const [importing, startImport] = useTransition();

  async function onFile(file: File | undefined) {
    setPreview(null);
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(te("fileTooBig"));
      return;
    }
    const text = await file.text();
    setCsv(text);
    setFileName(file.name);
    startCheck(async () => {
      const result = await previewImportAction(text);
      if (result.ok) setPreview(result);
      else setError(te(result.error));
    });
  }

  function runImport() {
    if (!csv) return;
    startImport(async () => {
      const result = await runImportAction(csv);
      if (!result.ok) {
        setError(te(result.error));
        return;
      }
      toast.success(t("done", { added: result.added, updated: result.updated }));
      setPreview(null);
      setCsv(null);
      setFileName("");
      if (inputRef.current) inputRef.current.value = "";
      if (result.failed.length > 0) {
        setError(
          result.failed.map((f) => `${t("line", { line: f.line })}: ${f.message}`).join("\n"),
        );
      }
    });
  }

  const problemText = (p: Extract<PreviewResult, { ok: true }>["problems"][number]) =>
    p.kind === "file"
      ? p.message
      : p.kind === "level"
        ? t("notAllowedLevel", { level: tl(p.level as "MEMBER") })
        : t("notAllowedPerson", { name: p.name });

  const changeCount = preview?.rows.length ?? 0;

  return (
    <div className="mt-6 flex flex-col gap-4">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        id="team-csv"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <Button asChild size="lg" variant="secondary" block>
        <label htmlFor="team-csv" className="cursor-pointer">
          <FileUp />
          {fileName || t("chooseFile")}
        </label>
      </Button>

      {checking && <p className="text-muted">{t("checking")}</p>}
      {error && <ErrorText>{error}</ErrorText>}

      {preview && (
        <>
          <Card>
            <p className="text-lg font-semibold">
              {t("summary", {
                add: preview.rows.filter((r) => r.action === "add").length,
                update: preview.rows.filter((r) => r.action === "update").length,
                unchanged: preview.unchanged,
              })}
            </p>
          </Card>

          {preview.problems.length > 0 && (
            <Card className="border-red/50">
              <h2 className="font-semibold text-red">{t("errorsTitle")}</h2>
              <ul className="mt-2 flex flex-col gap-1">
                {preview.problems.map((p, i) => (
                  <li key={i}>
                    <span className="font-semibold">{t("line", { line: p.line })}:</span>{" "}
                    {problemText(p)}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {preview.warnings.length > 0 && (
            <Card className="border-haldi/50">
              <h2 className="font-semibold text-haldi">{t("warningsTitle")}</h2>
              <ul className="mt-2 flex flex-col gap-1">
                {preview.warnings.map((w, i) => (
                  <li key={i}>
                    <span className="font-semibold">{t("line", { line: w.line })}:</span>{" "}
                    {w.message}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {changeCount > 0 && (
            <Card className="p-0">
              <ul className="divide-y divide-line">
                {preview.rows.map((r) => (
                  <li key={r.line} className="flex items-start gap-3 px-4 py-3">
                    <span
                      className={`mt-0.5 rounded-full border px-2 py-0.5 text-xs font-bold ${
                        r.action === "add" ? "border-green/50 text-green" : "border-ink/50 text-ink"
                      }`}
                    >
                      {r.action === "add" ? t("new") : t("update")}
                    </span>
                    <span className="flex-1">
                      <span className="block font-medium">{r.name}</span>
                      <span className="block text-sm [overflow-wrap:anywhere] text-muted">
                        {r.email} · {tl(r.makeLead ? "LEAD" : (r.accessLevel as "MEMBER"))}
                      </span>
                      {r.changes.length > 0 && (
                        <span className="block text-sm text-muted">{r.changes.join(", ")}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {changeCount === 0 && preview.problems.length === 0 && (
            <p className="text-muted">{t("nothingToDo")}</p>
          )}

          {changeCount > 0 && (
            <Button
              size="lg"
              block
              disabled={importing || preview.problems.length > 0}
              onClick={runImport}
            >
              {importing ? t("importing") : t("confirm", { count: changeCount })}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
