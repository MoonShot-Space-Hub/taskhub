"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Camera,
  Check,
  LogOut,
  MessageCircle,
  Pencil,
  Shield,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  addGroupMembersAction,
  leaveGroupAction,
  prepareUploadAction,
  removeGroupMemberAction,
  setGroupAdminAction,
  setGroupAdminsOnlyAction,
  setGroupArchivedAction,
  setGroupPhotoAction,
  updateGroupInfoAction,
} from "@/app/(app)/messages/actions";
import { useTaskSheet } from "@/components/tasks/task-sheet-provider";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import type { GroupPowers } from "@/lib/permissions";
import { shrinkImage } from "@/lib/shrink-image";
import { uploadPrepared } from "@/lib/upload";
import { cn } from "@/lib/utils";
import type { ChatTheme } from "@/lib/chat-theme";
import type { MediaPreview as Preview } from "@/server/chat-extras";
import { ConversationAvatar } from "./conversation-avatar";
import { useOnline } from "./presence-provider";
import { MediaPreview, ProfileActions, ProfileSettings } from "./profile-sections";

export type GroupMember = {
  id: string;
  name: string;
  team: string;
  role: "admin" | "member";
  guest: boolean;
  lastSeenAt: string | null;
};

/** How many people a group's profile shows before "View all". */
const MEMBERS_FIRST = 10;

export function GroupInfo({
  conversationId,
  kind,
  systemKey,
  title,
  description,
  createdAt,
  members,
  powers,
  meId,
  archived,
  photoFileId,
  canSetPhoto,
  media,
  muted,
  chatTheme,
  canSetTheme,
  adminsOnly = false,
  canSetAdminsOnly = false,
}: {
  conversationId: string;
  kind: "group" | "team" | "announcement" | "assistant";
  systemKey: string | null;
  title: string;
  description: string;
  createdAt: string;
  members: GroupMember[];
  powers: GroupPowers;
  meId: string;
  archived: boolean;
  photoFileId: string | null;
  canSetPhoto: boolean;
  media: Preview;
  muted: boolean;
  chatTheme: ChatTheme;
  /** Super Admin: may pick the theme everyone's chats use. */
  canSetTheme: boolean;
  /** "Only admins can send messages" is on. */
  adminsOnly?: boolean;
  /** I may turn "Only admins can send messages" on / off. */
  canSetAdminsOnly?: boolean;
}) {
  const t = useTranslations("groups");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const online = useOnline();
  const { contacts } = useTaskSheet();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(title);
  const [about, setAbout] = useState(description);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [allMembers, setAllMembers] = useState(false);

  async function changePhoto(input: File | undefined) {
    if (!input || !input.type.startsWith("image/")) return;
    setPhotoBusy(true);
    try {
      const { blob, name: fileName } = await shrinkImage(input);
      const mime = blob.type || "image/jpeg";
      const prepared = await prepareUploadAction(conversationId, {
        name: fileName,
        mime,
        size: blob.size,
      });
      if (!prepared.ok) throw new Error(prepared.error);
      const { error } = await uploadPrepared(prepared, blob, mime);
      if (error) throw error;
      const result = await setGroupPhotoAction(conversationId, {
        path: prepared.path,
        name: fileName,
        mime,
        size: blob.size,
      });
      if (!result.ok) throw new Error(result.error);
      toast.success(t("photoChanged"));
      router.refresh();
    } catch {
      toast.error(te("generic"));
    } finally {
      setPhotoBusy(false);
    }
  }

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    done: string,
    after?: () => void,
  ) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(done);
        after?.();
      } else toast.error(te(`group.${result.error ?? "generic"}`));
    });

  const inGroup = new Set(members.map((m) => m.id));
  const candidates = contacts
    .filter((c) => !inGroup.has(c.id))
    .filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 30);

  // A big group shows its first ten people, then "View all", like WhatsApp — so the
  // photos under the list are never a long scroll away.
  const memberQuery = memberSearch.trim().toLowerCase();
  const foundMembers = memberQuery
    ? members.filter((m) => `${m.name} ${m.team}`.toLowerCase().includes(memberQuery))
    : members;
  const shownMembers =
    allMembers || memberQuery ? foundMembers : foundMembers.slice(0, MEMBERS_FIRST);

  const kindNote =
    kind === "team"
      ? t("teamNote")
      : systemKey === "hods"
        ? t("hodsNote")
        : kind === "announcement"
          ? t("announcementNote")
          : null;

  return (
    <div className="glass flex flex-col gap-4 rounded-2xl border border-line p-4 lg:p-6">
      <header className="flex items-start gap-2">
        <Link
          data-back-link
          href={`/messages/${conversationId}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken"
          aria-label={t("backToChat")}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          <span className="relative">
            <ConversationAvatar
              kind={kind}
              photoUrl={photoFileId ? `/api/files/${photoFileId}` : null}
              size={96}
              colorSeed={conversationId}
            />
            {canSetPhoto && (
              <label
                className={cn(
                  "absolute -right-1 -bottom-1 flex size-11 cursor-pointer items-center justify-center rounded-full border-2 border-surface bg-wa-green text-white focus-within:outline-2 focus-within:outline-ink",
                  photoBusy && "opacity-60",
                )}
              >
                <Camera className="size-5" aria-hidden />
                <span className="sr-only">{t("changePhoto")}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={photoBusy}
                  onChange={(e) => {
                    void changePhoto(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </span>
          {editing ? (
            <div className="flex w-full max-w-md flex-col gap-2">
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                aria-label={t("name")}
              />
              <Textarea
                value={about}
                maxLength={500}
                onChange={(e) => setAbout(e.target.value)}
                placeholder={t("aboutPlaceholder")}
                aria-label={t("about")}
              />
              <div className="flex justify-center gap-2">
                <Button
                  disabled={pending || !name.trim()}
                  onClick={() =>
                    run(
                      () =>
                        updateGroupInfoAction(conversationId, { title: name, description: about }),
                      t("saved"),
                      () => {
                        setEditing(false);
                        router.refresh();
                      },
                    )
                  }
                >
                  <Check /> {t("save")}
                </Button>
                <Button variant="ghost" onClick={() => setEditing(false)}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="flex items-center gap-2 text-2xl font-bold break-words">
                {title}
                {powers.rename && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
                    aria-label={t("editName")}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                )}
              </h1>
              <p className="text-sm text-muted">
                {t("membersCount", { count: members.length })} ·{" "}
                {t("createdOn", {
                  date: format.dateTime(new Date(createdAt), {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  }),
                })}
              </p>
              {description && (
                <p className="max-w-md [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {description}
                </p>
              )}
            </>
          )}
        </div>
      </header>

      <ProfileActions conversationId={conversationId} name={title} muted={muted} />

      {kindNote && <p className="rounded-xl bg-sunken px-3 py-2 text-sm text-muted">{kindNote}</p>}

      {archived && (
        <p className="rounded-xl border border-haldi/40 bg-haldi/10 px-3 py-2 text-sm text-haldi">
          {t("archivedBanner")}
        </p>
      )}

      {powers.manageMembers && (
        <section className="flex flex-col gap-2">
          {adding ? (
            <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <Input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchPeople")}
                aria-label={t("searchPeople")}
              />
              <ul className="max-h-72 overflow-y-auto">
                {candidates.map((c) => (
                  <li key={c.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-sunken">
                      <input
                        type="checkbox"
                        className="size-5 accent-[var(--wa-green)]"
                        checked={picked.includes(c.id)}
                        onChange={() =>
                          setPicked((p) =>
                            p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id],
                          )
                        }
                      />
                      {c.name}
                    </label>
                  </li>
                ))}
                {candidates.length === 0 && (
                  <li className="px-2 py-3 text-sm text-muted">{t("nobodyFound")}</li>
                )}
              </ul>
              <div className="flex gap-2">
                <Button
                  disabled={pending || picked.length === 0}
                  onClick={() =>
                    run(
                      () => addGroupMembersAction(conversationId, picked),
                      t("added"),
                      () => {
                        setPicked([]);
                        setAdding(false);
                        router.refresh();
                      },
                    )
                  }
                >
                  <UserPlus /> {t("addCount", { count: picked.length })}
                </Button>
                <Button variant="ghost" onClick={() => setAdding(false)}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              <UserPlus /> {powers.guestsOnly ? t("addGuests") : t("addPeople")}
            </Button>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-1 font-semibold">{t("membersCount", { count: members.length })}</h2>
        {members.length > MEMBERS_FIRST && (
          <Input
            type="search"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder={t("searchMembers")}
            aria-label={t("searchMembers")}
            className="mb-1"
          />
        )}
        <ul className="divide-y divide-line">
          {shownMembers.map((m) => {
            const canRemove =
              powers.manageMembers && m.id !== meId && (!powers.guestsOnly || m.guest);
            const canAdmin = powers.makeAdmin && m.id !== meId;
            return (
              <li key={m.id} className="flex flex-col py-2">
                <div className="flex items-center gap-3">
                  <span className="relative inline-flex shrink-0" aria-hidden>
                    <ConversationAvatar kind="dm" personId={m.id} size={40} />
                    {online.has(m.id) && (
                      <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-surface bg-wa-green" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {m.id === meId ? t("you") : m.name}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {m.team}
                      {online.has(m.id) && ` · ${t("online")}`}
                    </span>
                  </span>
                  {m.role === "admin" && (
                    <span className="rounded-full border border-wa-green px-2 text-xs font-semibold text-wa-green">
                      {t("admin")}
                    </span>
                  )}
                  {m.guest && (
                    <span className="rounded-full border border-line px-2 text-xs text-muted">
                      {t("guest")}
                    </span>
                  )}
                  {(canRemove || canAdmin || m.id !== meId) && (
                    <button
                      type="button"
                      onClick={() => setMenu(menu === m.id ? null : m.id)}
                      aria-expanded={menu === m.id}
                      className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken"
                      aria-label={t("optionsFor", { name: m.name })}
                    >
                      ⋮
                    </button>
                  )}
                </div>
                {menu === m.id && (
                  <div className="mt-1 flex flex-wrap gap-2 pl-[3.25rem]">
                    {m.id !== meId && (
                      <Link
                        href={`/messages/dm/${m.id}`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-sunken pointer-coarse:min-h-11"
                      >
                        <MessageCircle className="size-4" aria-hidden /> {t("message")}
                      </Link>
                    )}
                    {canAdmin && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => setGroupAdminAction(conversationId, m.id, m.role !== "admin"),
                            t("saved"),
                            () => {
                              setMenu(null);
                              router.refresh();
                            },
                          )
                        }
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-sunken pointer-coarse:min-h-11"
                      >
                        <Shield className="size-4" aria-hidden />{" "}
                        {m.role === "admin" ? t("removeAdmin") : t("makeAdmin")}
                      </button>
                    )}
                    {canRemove && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => removeGroupMemberAction(conversationId, m.id),
                            t("removed"),
                            () => {
                              setMenu(null);
                              router.refresh();
                            },
                          )
                        }
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red/50 px-3 text-sm font-semibold text-red hover:bg-red/10 pointer-coarse:min-h-11"
                      >
                        <UserMinus className="size-4" aria-hidden /> {t("remove")}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {shownMembers.length === 0 && (
            <li className="py-3 text-sm text-muted">{t("nobodyFound")}</li>
          )}
        </ul>
        {!memberQuery && members.length > MEMBERS_FIRST && (
          <button
            type="button"
            onClick={() => setAllMembers((v) => !v)}
            aria-expanded={allMembers}
            className="min-h-11 rounded-lg px-1 text-sm font-semibold text-wa-green hover:underline"
          >
            {allMembers ? t("showFewer") : t("viewAllMembers", { count: members.length })}
          </button>
        )}
      </section>

      <MediaPreview conversationId={conversationId} preview={media} />

      <ProfileSettings
        conversationId={conversationId}
        theme={chatTheme}
        canSetTheme={canSetTheme}
      />

      {(canSetAdminsOnly || adminsOnly) && (
        <section className="glass flex items-start gap-3 rounded-2xl border border-line p-4">
          <span className="min-w-0 flex-1">
            <span id="admins-only-label" className="block font-semibold">
              {t("adminsOnlyTitle")}
            </span>
            <span className="block text-sm text-muted">{t("adminsOnlyHint")}</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={adminsOnly}
            aria-labelledby="admins-only-label"
            disabled={!canSetAdminsOnly || pending}
            onClick={() =>
              run(
                () => setGroupAdminsOnlyAction(conversationId, !adminsOnly),
                adminsOnly ? t("adminsOnlyOffDone") : t("adminsOnlyOnDone"),
                () => router.refresh(),
              )
            }
            className={cn(
              "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-60",
              adminsOnly ? "bg-wa-green" : "bg-line",
            )}
          >
            <span
              className={cn(
                "inline-block size-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none",
                adminsOnly ? "translate-x-5" : "translate-x-0",
              )}
            />
          </button>
        </section>
      )}

      {powers.archive &&
        (archived ? (
          <Button
            variant="secondary"
            className="self-start"
            disabled={pending}
            onClick={() =>
              run(() => setGroupArchivedAction(conversationId, false), t("restoredGroup"))
            }
          >
            <ArchiveRestore /> {t("restoreGroup")}
          </Button>
        ) : confirmArchive ? (
          <div className="flex flex-col gap-2 rounded-xl border border-red/40 p-3">
            <p>{t("archiveGroupConfirm")}</p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                disabled={pending}
                onClick={() =>
                  run(
                    () => setGroupArchivedAction(conversationId, true),
                    t("archivedGroup"),
                    () => setConfirmArchive(false),
                  )
                }
              >
                <Archive /> {t("archiveGroup")}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmArchive(false)}>
                <X /> {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => setConfirmArchive(true)}
          >
            <Archive /> {t("archiveGroup")}
          </Button>
        ))}

      {powers.leave &&
        (confirmLeave ? (
          <div className="flex flex-col gap-2 rounded-xl border border-red/40 p-3">
            <p>{t("leaveConfirm")}</p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                disabled={pending}
                onClick={() =>
                  run(
                    () => leaveGroupAction(conversationId),
                    t("left"),
                    () => router.push("/messages"),
                  )
                }
              >
                <LogOut /> {t("leave")}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmLeave(false)}>
                <X /> {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="danger"
            className={cn("self-start")}
            onClick={() => setConfirmLeave(true)}
          >
            <LogOut /> {t("leave")}
          </Button>
        ))}
    </div>
  );
}
