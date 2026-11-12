"use client";

import { Archive, ArchiveRestore, History, Pencil, Pin, PinOff, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addDocCommentAction,
  docVersionAction,
  saveDocAction,
  setDocFlagsAction,
} from "@/app/(app)/docs/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { toggleCheck } from "@/lib/markdown";
import type { Doc } from "@/server/docs";
import { DocBody } from "./doc-body";
import { DocEditor } from "./doc-editor";

type Version = { version: number; title: string; editedBy: string | null; createdAt: string };
type Comment = { id: string; authorId: string; body: string; createdAt: string };

/** One page: read, edit, older versions (look or bring back), comments. */
export function DocPage({
  doc,
  versions,
  comments,
  canEdit,
  place,
  names,
}: {
  doc: Doc;
  versions: Version[];
  comments: Comment[];
  canEdit: boolean;
  /** "Company-wide" or the team's name. */
  place: string;
  names: Record<string, string>;
}) {
  const t = useTranslations("docs");
  const format = useFormatter();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [old, setOld] = useState<null | { version: number; title: string; body: string }>(null);
  const [comment, setComment] = useState("");
  const [pending, startTransition] = useTransition();
  const when = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) toast.error(t(`errors.${result.error ?? "generic"}`));
      else if (done) toast.success(done);
      router.refresh();
    });

  if (editing) {
    return (
      <DocEditor
        id={doc.id}
        title={doc.title}
        body={doc.body}
        version={doc.version}
        teams={[]}
        teamId={doc.teamId ?? ""}
        onDone={() => setEditing(false)}
      />
    );
  }

  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-ink">{place}</p>
        <h1 className="text-2xl font-bold [overflow-wrap:anywhere] lg:text-3xl">{doc.title}</h1>
        <p className="text-sm text-muted">
          {t("versionLine", {
            version: doc.version,
            date: when(doc.updatedAt),
            name: doc.updatedBy ? (names[doc.updatedBy] ?? "—") : "—",
          })}
          {doc.archived && ` · ${t("archivedTag")}`}
        </p>
        <div className="flex flex-wrap gap-2">
          {canEdit && !doc.archived && (
            <Button onClick={() => setEditing(true)}>
              <Pencil /> {t("edit")}
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => setShowVersions((v) => !v)}
            aria-expanded={showVersions}
          >
            <History /> {t("versions", { count: versions.length })}
          </Button>
          {canEdit && (
            <>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => run(() => setDocFlagsAction(doc.id, { pinned: !doc.pinned }))}
              >
                {doc.pinned ? <PinOff /> : <Pin />} {doc.pinned ? t("unpin") : t("pin")}
              </Button>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  if (!doc.archived && !window.confirm(t("archiveConfirm"))) return;
                  run(
                    () => setDocFlagsAction(doc.id, { archived: !doc.archived }),
                    doc.archived ? t("restored") : t("archived"),
                  );
                }}
              >
                {doc.archived ? <ArchiveRestore /> : <Archive />}
                {doc.archived ? t("restore") : t("archive")}
              </Button>
            </>
          )}
        </div>
      </header>

      {showVersions && (
        <section className="rounded-2xl border border-line bg-surface p-3">
          <h2 className="mb-2 font-semibold">{t("olderVersions")}</h2>
          <ul className="flex flex-col">
            {versions.map((v) => (
              <li key={v.version}>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const found = await docVersionAction(doc.id, v.version);
                      if (found) setOld(found);
                    })
                  }
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-sunken"
                >
                  <span className="font-semibold tabular-nums">v{v.version}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted">
                    {when(v.createdAt)} · {v.editedBy ? (names[v.editedBy] ?? "—") : "—"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {old && (
        <section className="rounded-2xl border-2 border-haldi/50 bg-haldi/5 p-4">
          <p className="mb-2 font-semibold text-haldi">
            {t("lookingAt", { version: old.version })}
          </p>
          <h2 className="mb-2 text-xl font-bold">{old.title}</h2>
          <DocBody body={old.body} />
          <div className="mt-3 flex flex-wrap gap-2">
            {canEdit && !doc.archived && old.version !== doc.version && (
              <Button
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(t("bringBackConfirm", { version: old.version }))) return;
                  run(
                    () =>
                      saveDocAction({
                        id: doc.id,
                        title: old.title,
                        body: old.body,
                        baseVersion: doc.version,
                      }),
                    t("broughtBack"),
                  );
                  setOld(null);
                }}
              >
                <ArchiveRestore /> {t("bringBack")}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setOld(null)}>
              {t("close")}
            </Button>
          </div>
        </section>
      )}

      <div className="rounded-2xl border border-line bg-surface p-4 lg:p-6">
        {doc.body.trim() ? (
          <DocBody
            body={doc.body}
            onToggle={
              canEdit && !doc.archived
                ? (index) =>
                    run(() =>
                      saveDocAction({
                        id: doc.id,
                        title: doc.title,
                        body: toggleCheck(doc.body, index),
                        baseVersion: doc.version,
                      }),
                    )
                : undefined
            }
          />
        ) : (
          <p className="text-muted">{t("emptyPage")}</p>
        )}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("comments")}</h2>
        {comments.length === 0 && <p className="text-sm text-muted">{t("noComments")}</p>}
        <ul className="flex flex-col gap-2">
          {comments.map((c) => (
            <li key={c.id} className="rounded-xl bg-sunken px-3 py-2">
              <p className="text-sm text-muted">
                <span className="font-semibold text-text">{names[c.authorId] ?? "—"}</span> ·{" "}
                {when(c.createdAt)}
              </p>
              <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{c.body}</p>
            </li>
          ))}
        </ul>
        {!doc.archived && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const text = comment;
              run(() => addDocCommentAction(doc.id, text));
              setComment("");
            }}
          >
            <Textarea
              rows={2}
              value={comment}
              maxLength={5000}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t("commentPlaceholder")}
              aria-label={t("commentPlaceholder")}
            />
            <Button
              type="submit"
              size="icon"
              disabled={pending || !comment.trim()}
              aria-label={t("send")}
            >
              <Send />
            </Button>
          </form>
        )}
      </section>
    </article>
  );
}
