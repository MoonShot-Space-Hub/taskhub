"use client";

import {
  ArrowLeft,
  LayoutGrid,
  List as ListIcon,
  type LucideIcon,
  MoreVertical,
  Search,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { type ReactNode, useSyncExternalStore } from "react";
import { Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/**
 * Shared building blocks for the Trainings and SOPs library pages (owner's "premium
 * Notion/Linear" redesign, 2026-12-09): one header, one search/filter/sort/view
 * toolbar, one card/row shape (Grid and List share it), one three-dot menu, one
 * dedicated document view. Neither module's own data or permission logic lives here —
 * only layout.
 */

export type LibraryViewMode = "grid" | "list";
export type LibrarySort = "default" | "az" | "za";

/** One `localStorage`-backed grid/list preference per library — own key, own
 * listeners, same pattern Projects' own card/table toggle already uses (`VIEW_KEY` /
 * `useSyncExternalStore` in `projects-view.tsx`) — remembered per device. */
export function createLibraryViewPreference(storageKey: string) {
  const listeners = new Set<() => void>();
  function subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  function read(): LibraryViewMode {
    try {
      return localStorage.getItem(storageKey) === "list" ? "list" : "grid";
    } catch {
      return "grid";
    }
  }
  return function useLibraryView(): [LibraryViewMode, (v: LibraryViewMode) => void] {
    const view = useSyncExternalStore(subscribe, read, () => "grid" as const);
    const setView = (v: LibraryViewMode) => {
      try {
        localStorage.setItem(storageKey, v);
      } catch {
        // Private window / storage off: the choice just isn't remembered.
      }
      listeners.forEach((fn) => fn());
    };
    return [view, setView];
  };
}

/** Title + subtitle on the left, action buttons (New X, Archived) on the right. */
export function LibraryHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-text lg:text-3xl">{title}</h1>
        <p className="text-muted">{subtitle}</p>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** Search + department filter + sort + Grid/List toggle, one compact row that wraps
 * on narrow screens — shared by Trainings and SOPs. */
export function LibraryToolbar({
  query,
  onQuery,
  searchLabel,
  dept,
  onDept,
  deptOptions,
  deptLabel,
  sort,
  onSort,
  sortLabels,
  view,
  onView,
  gridLabel,
  listLabel,
  resultLabel,
}: {
  query: string;
  onQuery: (v: string) => void;
  searchLabel: string;
  dept: string;
  onDept: (v: string) => void;
  deptOptions: { value: string; label: string }[];
  deptLabel: string;
  sort: LibrarySort;
  onSort: (v: LibrarySort) => void;
  sortLabels: Record<LibrarySort, string>;
  view: LibraryViewMode;
  onView: (v: LibraryViewMode) => void;
  gridLabel: string;
  listLabel: string;
  resultLabel: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[160px] flex-1 basis-56">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={searchLabel}
            aria-label={searchLabel}
            className="pl-9"
          />
        </label>
        <Select
          value={dept}
          onChange={(e) => onDept(e.target.value)}
          aria-label={deptLabel}
          className="w-auto min-w-[148px] shrink-0"
        >
          {deptOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select
          value={sort}
          onChange={(e) => onSort(e.target.value as LibrarySort)}
          aria-label={sortLabels.default}
          className="w-auto min-w-[112px] shrink-0"
        >
          <option value="default">{sortLabels.default}</option>
          <option value="az">{sortLabels.az}</option>
          <option value="za">{sortLabels.za}</option>
        </Select>
        <div className="flex shrink-0 overflow-hidden rounded-xl border border-line">
          <button
            type="button"
            aria-pressed={view === "grid"}
            aria-label={gridLabel}
            onClick={() => onView("grid")}
            className={cn(
              "flex size-11 items-center justify-center",
              view === "grid"
                ? "bg-ink text-ink-foreground"
                : "bg-surface text-muted hover:bg-sunken",
            )}
          >
            <LayoutGrid className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={view === "list"}
            aria-label={listLabel}
            onClick={() => onView("list")}
            className={cn(
              "flex size-11 items-center justify-center border-l border-line",
              view === "list"
                ? "bg-ink text-ink-foreground"
                : "bg-surface text-muted hover:bg-sunken",
            )}
          >
            <ListIcon className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <p className="text-sm text-muted">{resultLabel}</p>
    </div>
  );
}

/** The 36-40px rounded icon badge every card and the detail view share. */
export function LibraryIcon({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl bg-ink/10 text-ink",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

/** One department/audience chip. */
export function DeptBadge({
  children,
  muted,
}: {
  children: ReactNode;
  /** The "For everyone" / "Company-wide" chip, toned down a little. */
  muted?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center truncate rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold",
        muted ? "text-muted" : "text-text",
      )}
    >
      {children}
    </span>
  );
}

export type LibraryMenuItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

/** The floating three-dot menu. Closes on outside click, Escape, picking an action or
 * opening another menu (all Radix `DropdownMenu` defaults — see `status-tag.tsx` for
 * the same pattern) and never expands the card or shifts layout, since it is always a
 * sibling of the card's own open-button, never nested inside it. */
export function LibraryMenu({ items, label }: { items: LibraryMenuItem[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
          className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
        >
          <MoreVertical className="size-4" aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 flex w-48 flex-col gap-0.5 rounded-xl border border-line bg-surface p-1.5 shadow-lg outline-none"
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.key}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn(
                "flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-sm font-semibold outline-none hover:bg-sunken data-[disabled]:opacity-50 pointer-coarse:min-h-11",
                item.destructive ? "text-red" : "text-text",
              )}
            >
              <item.icon className="size-4 shrink-0" aria-hidden />
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** One card (Grid) or row (List) — icon, title, short description (Grid only),
 * badges, an optional extra slot (a status chip) and the three-dot menu. The whole
 * card opens the document; the menu sits beside it, as a sibling, so it never
 * triggers the open action and never nests a button inside a button. */
export function LibraryItem({
  mode,
  icon,
  title,
  description,
  badges,
  extra,
  menu,
  onOpen,
  dim,
}: {
  mode: LibraryViewMode;
  icon: LucideIcon;
  title: string;
  description?: string | null;
  badges: ReactNode;
  extra?: ReactNode;
  menu: ReactNode;
  onOpen: () => void;
  dim?: boolean;
}) {
  if (mode === "list") {
    return (
      <li
        className={cn(
          "flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2",
          dim && "opacity-70",
        )}
      >
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
        >
          <LibraryIcon icon={icon} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold [overflow-wrap:anywhere] text-text">
              {title}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-1.5">{badges}</span>
          </span>
        </button>
        {extra}
        {menu}
      </li>
    );
  }
  return (
    <li
      className={cn(
        "relative flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs transition-colors hover:border-ink/30",
        dim && "opacity-70",
      )}
    >
      <div className="absolute top-2.5 right-2.5">{menu}</div>
      <button type="button" onClick={onOpen} className="flex flex-1 flex-col gap-2 text-left">
        <LibraryIcon icon={icon} />
        <span className="line-clamp-2 pr-7 leading-snug font-semibold [overflow-wrap:anywhere] text-text">
          {title}
        </span>
        {description && (
          <span className="line-clamp-2 text-sm [overflow-wrap:anywhere] text-muted">
            {description}
          </span>
        )}
        {extra}
      </button>
      <div className="mt-auto flex flex-wrap gap-1.5">{badges}</div>
    </li>
  );
}

/** Grid/List container — the grid itself steps 1 → 2 → 3 → 4 columns by width. */
export function LibraryGrid({ mode, children }: { mode: LibraryViewMode; children: ReactNode }) {
  return (
    <ul
      className={
        mode === "grid"
          ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          : "flex flex-col gap-2"
      }
    >
      {children}
    </ul>
  );
}

/** The dedicated document view that replaces expanding a card in place. */
export function LibraryDetail({
  icon,
  title,
  meta,
  badges,
  backLabel,
  onBack,
  actions,
  children,
}: {
  icon: LucideIcon;
  title: string;
  meta?: ReactNode;
  badges?: ReactNode;
  backLabel: string;
  onBack: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4">
      <button
        type="button"
        onClick={onBack}
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-muted hover:bg-sunken hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden /> {backLabel}
      </button>
      <div className="flex items-start gap-3">
        <LibraryIcon icon={icon} className="size-11" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold [overflow-wrap:anywhere] text-text sm:text-2xl">
            {title}
          </h1>
          {meta}
        </div>
      </div>
      {badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-6">
        {children}
      </div>
      {actions}
    </div>
  );
}
