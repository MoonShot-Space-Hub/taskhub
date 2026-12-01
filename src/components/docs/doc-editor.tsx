"use client";

import {
  Bold,
  Eye,
  Heading,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Pencil,
  Save,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveDocAction } from "@/app/(app)/docs/actions";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { DocBody } from "./doc-body";

/**
 * Write or change a page: title, team (new pages), and text with simple buttons for
 * headings, bold, lists, checklists and links. "Preview" shows how it will look.
 */
export function DocEditor({
  id,
  title: startTitle,
  body: startBody,
  version,
  teams,
  teamId: startTeam,
  onDone,
}: {
  id: string | null;
  title: string;
  body: string;
  version: number | null;
  /** Where a new page may go ("" = company-wide). */
  teams: { id: string; name: string }[];
  teamId: string;
  onDone?: () => void;
}) {
  const t = useTranslations("docs");
  const router = useRouter();
  const [title, setTitle] = useState(startTitle);
  const [body, setBody] = useState(startBody);
  // The version this edit started from, frozen: a background refresh hands this
  // component the newest `version`, which would let a save silently overwrite
  // someone else's edit made meanwhile (the server's baseVersion check).
  const [baseVersion] = useState(version);
  const [teamId, setTeamId] = useState(startTeam);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);

  /** Puts `before` / `after` around the selected text (or at the start of the line). */
  const wrap = (before: string, after = "", linePrefix = false) => {
    const el = area.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    let next: string;
    let cursor: number;
    if (linePrefix) {
      const lineStart = body.lastIndexOf("\n", s - 1) + 1;
      next = body.slice(0, lineStart) + before + body.slice(lineStart);
      cursor = e + before.length;
    } else {
      const picked = body.slice(s, e) || t("text");
      next = body.slice(0, s) + before + picked + after + body.slice(e);
      cursor = s + before.length + picked.length + after.length;
    }
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursor, cursor);
    });
  };

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await saveDocAction({
        id,
        teamId: teamId || null,
        title,
        body,
        baseVersion,
      });
      if (!result.ok) return setError(t(`errors.${result.error}`));
      toast.success(t("saved"));
      if (onDone) onDone();
      else router.push(`/docs/${result.id}`);
      router.refresh();
    });
  }

  // What each formatting button puts around the text (or at the start of the line).
  const TOOLS = {
    heading: { Icon: Heading, before: "## ", after: "", line: true },
    bold: { Icon: Bold, before: "**", after: "**", line: false },
    list: { Icon: List, before: "- ", after: "", line: true },
    numbered: { Icon: ListOrdered, before: "1. ", after: "", line: true },
    checklist: { Icon: ListChecks, before: "- [ ] ", after: "", line: true },
    link: { Icon: Link2, before: "[", after: "](https://)", line: false },
  } as const;

  return (
    <div className="flex flex-col gap-4">
      <Field label={t("pageTitle")}>
        <Input
          value={title}
          maxLength={200}
          autoFocus={!id}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      {!id && (
        <Field label={t("forWhom")}>
          <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            {teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-sunken p-1">
        {(Object.keys(TOOLS) as (keyof typeof TOOLS)[]).map((key) => {
          const { Icon, before, after, line } = TOOLS[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => wrap(before, after, line)}
              disabled={preview}
              aria-label={t(`tools.${key}`)}
              title={t(`tools.${key}`)}
              className="flex size-11 items-center justify-center rounded-lg hover:bg-surface disabled:opacity-40"
            >
              <Icon className="size-5" aria-hidden />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          aria-pressed={preview}
          className={cn(
            "ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 font-semibold",
            preview ? "bg-surface text-ink shadow-xs" : "hover:bg-surface",
          )}
        >
          {preview ? (
            <Pencil className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
          {preview ? t("write") : t("preview")}
        </button>
      </div>

      {preview ? (
        <div className="min-h-64 rounded-xl border border-line bg-surface p-4">
          {body.trim() ? <DocBody body={body} /> : <p className="text-muted">{t("emptyPage")}</p>}
        </div>
      ) : (
        <textarea
          ref={area}
          value={body}
          maxLength={100_000}
          onChange={(e) => setBody(e.target.value)}
          aria-label={t("text")}
          placeholder={t("placeholder")}
          className="min-h-80 w-full rounded-xl border border-line bg-surface p-4 font-mono text-base leading-relaxed focus-visible:outline-2 focus-visible:outline-ink lg:text-sm"
        />
      )}
      <p className="text-sm text-muted">{t("formatHint")}</p>

      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex flex-wrap gap-2">
        <Button size="lg" disabled={pending || !title.trim()} onClick={save}>
          <Save /> {t("save")}
        </Button>
        {onDone && (
          <Button size="lg" variant="ghost" onClick={onDone}>
            {t("cancel")}
          </Button>
        )}
      </div>
    </div>
  );
}
