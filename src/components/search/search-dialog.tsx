"use client";

import {
  BookOpen,
  CheckSquare,
  FileText,
  FolderKanban,
  KeyRound,
  KanbanSquare,
  ListTree,
  ListTodo,
  MessageCircle,
  MessagesSquare,
  NotebookPen,
  Search,
  UserRound,
} from "lucide-react";
import { SearchIcon } from "@/components/layout/nav-icons";
import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { searchAction } from "@/app/(app)/search/actions";
import { Stamp } from "@/components/stamp";
import { MIN_QUERY, SEARCH_FILTERS, type SearchFilter } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { SearchHit } from "@/server/search";

const Ctx = createContext<() => void>(() => {});

/** Opens search from a search button (no keyboard shortcut — owner, 2026-11-26). */
export function SearchProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Ctx value={() => setOpen(true)}>
      {children}
      {open && <SearchDialog onClose={() => setOpen(false)} />}
    </Ctx>
  );
}

/** "Search…" in the side menu; a round button on phones. */
export function SearchButton({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations("search");
  const open = use(Ctx);
  if (compact) {
    return (
      <button
        type="button"
        onClick={open}
        aria-label={t("open")}
        className={cn(
          "inline-flex size-12 items-center justify-center rounded-full border border-line bg-surface text-text hover:bg-sunken",
          className,
        )}
      >
        <SearchIcon className="size-5" aria-hidden />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      className={cn(
        "flex min-h-11 w-full items-center gap-2.5 rounded-full border border-line bg-surface px-4 text-left text-sm text-muted shadow-xs transition-colors hover:border-ink/30 hover:text-text focus-visible:border-ink/40",
        className,
      )}
    >
      <SearchIcon className="size-4 shrink-0" aria-hidden />
      <span className="flex-1 truncate">{t("placeholderShort")}</span>
    </button>
  );
}

function hrefOf(hit: SearchHit): string {
  switch (hit.kind) {
    case "task":
      return `/tasks?task=${hit.id}`;
    case "person":
      return `/messages/dm/${hit.id}`;
    case "chat":
      return `/messages/${hit.id}`;
    case "message":
      return `/messages/${hit.conversationId}`;
    case "note":
      return `/notes/${hit.id}`;
    case "sop":
      return `/sops?q=${encodeURIComponent(hit.title)}`;
    case "subtask":
      return `/tasks?task=${hit.id}`;
    case "project":
      return `/tasks/projects?team=${hit.teamSlug}&project=${hit.id}`;
    case "projectTask":
      return `/tasks/projects?team=${hit.teamSlug}&project=${hit.projectId}`;
    case "doc":
      return `/docs/${hit.id}`;
    case "trackerItem":
      return `/trackers/${hit.slug}?item=${hit.id}`;
    case "tool":
      return `/tools`;
  }
}

/** The small grey line under a result. */
function detailOf(hit: SearchHit): string {
  switch (hit.kind) {
    case "task":
      return hit.code;
    case "subtask":
      return [hit.code, hit.path].filter(Boolean).join(" · ");
    case "projectTask":
      return hit.project;
    case "person":
    case "tool":
      return hit.team;
    case "message":
      return hit.chat;
    case "trackerItem":
      return hit.tracker;
    default:
      return "";
  }
}

const ICONS = {
  task: CheckSquare,
  subtask: ListTree,
  project: FolderKanban,
  projectTask: ListTodo,
  person: UserRound,
  chat: MessagesSquare,
  message: MessageCircle,
  doc: FileText,
  sop: BookOpen,
  note: NotebookPen,
  trackerItem: KanbanSquare,
  tool: KeyRound,
} as const;

const FILTERS = Object.keys(SEARCH_FILTERS) as SearchFilter[];

function SearchDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("search");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState("");
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  const latest = useRef("");

  // Search shortly after typing stops; only the newest answer is shown.
  useEffect(() => {
    const q = query.trim();
    const key = `${filter}:${q}`;
    latest.current = key;
    if (q.length < MIN_QUERY) return;
    const timer = setTimeout(() => {
      startTransition(async () => {
        const result = await searchAction(q, filter);
        if (latest.current === key) {
          setHits(result);
          setSearched(key);
          setActive(0);
        }
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [query, filter]);

  const shown = query.trim().length >= MIN_QUERY ? hits : [];
  const go = (hit: SearchHit) => {
    onClose();
    router.push(hrefOf(hit));
  };

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/40" />
        <Dialog.Content className="glass fixed inset-x-0 top-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-[640px] flex-col border border-line shadow-xl sm:top-[10vh] sm:rounded-3xl">
          <Dialog.Title className="sr-only">{t("title")}</Dialog.Title>
          <Dialog.Description className="sr-only">{t("hint")}</Dialog.Description>
          <div className="flex items-center gap-2 border-b border-line px-4 pt-[env(safe-area-inset-top)]">
            <Search className="size-5 shrink-0 text-muted" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => Math.min(i + 1, shown.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter" && shown[active]) {
                  e.preventDefault();
                  go(shown[active]);
                }
              }}
              placeholder={t("placeholder")}
              aria-label={t("title")}
              aria-controls="search-results"
              aria-activedescendant={shown[active] ? `hit-${active}` : undefined}
              role="combobox"
              aria-expanded={shown.length > 0}
              className="min-h-14 flex-1 bg-transparent text-lg outline-none"
            />
            <Dialog.Close className="min-h-11 rounded-lg px-2 text-sm font-semibold text-muted hover:text-text">
              {t("close")}
            </Dialog.Close>
          </div>

          <div
            role="group"
            aria-label={t("filterLabel")}
            className="flex gap-1.5 overflow-x-auto border-b border-line px-3 py-2"
          >
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-sm font-semibold whitespace-nowrap",
                  filter === f
                    ? "border-ink bg-ink text-ink-foreground"
                    : "border-line bg-surface text-muted hover:bg-sunken hover:text-text",
                )}
              >
                {t(`filters.${f}`)}
              </button>
            ))}
          </div>

          <div className="overflow-y-auto p-2" aria-live="polite">
            {query.trim().length < MIN_QUERY ? (
              <p className="px-3 py-6 text-center text-muted">{t("hint")}</p>
            ) : shown.length === 0 ? (
              <p className="px-3 py-6 text-center text-muted">
                {pending || searched !== `${filter}:${query.trim()}`
                  ? t("searching")
                  : t("nothing")}
              </p>
            ) : (
              <ul id="search-results" role="listbox" aria-label={t("results")}>
                {shown.map((hit, i) => {
                  const Icon = ICONS[hit.kind];
                  const first = i === 0 || shown[i - 1]!.kind !== hit.kind;
                  return (
                    <li key={`${hit.kind}-${hit.id}`} role="presentation">
                      {first && (
                        <p className="px-3 pt-3 pb-1 text-xs font-bold tracking-wide text-muted uppercase">
                          {t(`kinds.${hit.kind}`)}
                        </p>
                      )}
                      <button
                        type="button"
                        id={`hit-${i}`}
                        role="option"
                        aria-selected={i === active}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(hit)}
                        className={cn(
                          "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left",
                          i === active ? "bg-ink/10" : "hover:bg-sunken",
                        )}
                      >
                        <Icon className="size-5 shrink-0 text-muted" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{hit.title}</span>
                          {detailOf(hit) && (
                            <span className="block truncate text-xs text-muted">
                              {detailOf(hit)}
                            </span>
                          )}
                        </span>
                        {(hit.kind === "task" ||
                          hit.kind === "subtask" ||
                          hit.kind === "project" ||
                          hit.kind === "projectTask") && <Stamp status={hit.status} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
