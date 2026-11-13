"use client";

import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { checkImportAction, runImportAction } from "@/app/(app)/tasks/import/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ImportError, ImportTask } from "@/lib/task-import";

type Checked =
  | { kind: "ready"; tasks: ImportTask[] }
  | { kind: "errors"; errors: ImportError[] }
  | { kind: "done"; created: string[]; failed: { row: number; error: string }[] };

/**
 * Import tasks from Excel: 1 download the sample, 2 fill it, 3 upload → the app checks
 * every row first; nothing is created until the sheet is fully right and you confirm.
 */
export function TaskImport() {
  const t = useTranslations("taskImport");
  const format = useFormatter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [busy, startTransition] = useTransition();

  const formWith = (f: File) => {
    const form = new FormData();
    form.set("file", f);
    return form;
  };

  const check = (f: File) => {
    setFile(f);
    setChecked(null);
    startTransition(async () => {
      const result = await checkImportAction(formWith(f));
      if (result.ok) setChecked({ kind: "ready", tasks: result.tasks });
      else if ("file" in result) toast.error(t(`file.${result.file}`));
      else setChecked({ kind: "errors", errors: result.errors });
    });
  };

  const run = () => {
    if (!file) return;
    startTransition(async () => {
      const result = await runImportAction(formWith(file));
      if (result.ok) {
        setChecked({ kind: "done", created: result.created, failed: result.failed });
        toast.success(t("created", { count: result.created.length }));
      } else if ("file" in result) toast.error(t(`file.${result.file}`));
      else setChecked({ kind: "errors", errors: result.errors });
    });
  };

  const date = (iso: string) =>
    format.dateTime(new Date(`${iso}T00:00:00+05:30`), {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex size-7 items-center justify-center rounded-full bg-ink text-sm font-bold text-ink-foreground">
            1
          </span>
          {t("step1")}
        </h2>
        <p className="text-muted">{t("step1Hint")}</p>
        <a
          href="/api/tasks/import-template"
          className={buttonVariants({ variant: "secondary", className: "self-start" })}
        >
          <Download aria-hidden /> {t("download")}
        </a>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex size-7 items-center justify-center rounded-full bg-ink text-sm font-bold text-ink-foreground">
            2
          </span>
          {t("step2")}
        </h2>
        <div className="-mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-3 font-semibold">{t("colColumn")}</th>
                <th className="py-1 pr-3 font-semibold">{t("colRequired")}</th>
                <th className="py-1 font-semibold">{t("colExample")}</th>
              </tr>
            </thead>
            <tbody>
              {(["what", "who", "due", "priority", "details"] as const).map((k) => (
                <tr key={k} className="border-t border-line">
                  <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                    {t(`cols.${k}.name`)}
                  </td>
                  <td className="py-2 pr-3">{t(`cols.${k}.required`)}</td>
                  <td className="py-2 text-muted">{t(`cols.${k}.example`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">{t("rules")}</p>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex size-7 items-center justify-center rounded-full bg-ink text-sm font-bold text-ink-foreground">
            3
          </span>
          {t("step3")}
        </h2>
        <input
          ref={inputRef}
          id="task-import-file"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) check(f);
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => inputRef.current?.click()} disabled={busy}>
            <Upload aria-hidden /> {busy && !checked ? t("checking") : t("upload")}
          </Button>
          {file && (
            <span className="flex min-w-0 items-center gap-2 text-sm text-muted">
              <FileSpreadsheet className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{file.name}</span>
            </span>
          )}
        </div>
      </Card>

      {checked?.kind === "errors" && (
        <Card className="flex flex-col gap-3 border-red/40" role="alert">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-red">
            <AlertTriangle className="size-5" aria-hidden />
            {t("notImported", { count: checked.errors.length })}
          </h2>
          <p className="text-muted">{t("fixAndUpload")}</p>
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-1 pr-3 font-semibold">{t("row")}</th>
                  <th className="py-1 pr-3 font-semibold">{t("column")}</th>
                  <th className="py-1 font-semibold">{t("problem")}</th>
                </tr>
              </thead>
              <tbody>
                {checked.errors.slice(0, 200).map((e, i) => (
                  <tr key={i} className="border-t border-line align-top">
                    <td className="py-2 pr-3 tabular-nums">{e.row > 0 ? e.row : "—"}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{e.column || "—"}</td>
                    <td className="py-2 [overflow-wrap:anywhere]">
                      {t(`problems.${e.problem}`, { value: e.value ?? "" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {checked?.kind === "ready" && (
        <Card className="flex flex-col gap-3 border-green/40">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-green">
            <CheckCircle2 className="size-5" aria-hidden />
            {t("readyTitle", { count: checked.tasks.length })}
          </h2>
          <div className="-mx-1 max-h-96 overflow-auto px-1">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="sticky top-0 bg-surface text-muted">
                <tr>
                  <th className="py-1 pr-3 font-semibold">{t("row")}</th>
                  <th className="py-1 pr-3 font-semibold">{t("cols.what.name")}</th>
                  <th className="py-1 pr-3 font-semibold">{t("whoShort")}</th>
                  <th className="py-1 pr-3 font-semibold">{t("dueShort")}</th>
                  <th className="py-1 font-semibold">{t("cols.priority.name")}</th>
                </tr>
              </thead>
              <tbody>
                {checked.tasks.map((task) => (
                  <tr key={task.row} className="border-t border-line align-top">
                    <td className="py-2 pr-3 tabular-nums">{task.row}</td>
                    <td className="py-2 pr-3 [overflow-wrap:anywhere]">{task.title}</td>
                    <td className="py-2 pr-3">{task.ownerName}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{date(task.dueDate)}</td>
                    <td className="py-2">{t(`priorities.${task.priority}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted">{t("readyHint")}</p>
          <Button onClick={run} disabled={busy} className="self-start">
            <Upload aria-hidden />
            {busy ? t("importing") : t("importButton", { count: checked.tasks.length })}
          </Button>
        </Card>
      )}

      {checked?.kind === "done" && (
        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-green">
            <CheckCircle2 className="size-5" aria-hidden />
            {t("created", { count: checked.created.length })}
          </h2>
          {checked.failed.length > 0 && (
            <p className="text-red">
              {t("someFailed", { rows: checked.failed.map((f) => f.row).join(", ") })}
            </p>
          )}
          <Link href="/tasks?view=all" className={buttonVariants({ className: "self-start" })}>
            {t("openTasks")}
          </Link>
        </Card>
      )}
    </div>
  );
}
