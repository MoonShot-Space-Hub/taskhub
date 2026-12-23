import type { ReactNode, SyntheticEvent } from "react";
import { cn } from "@/lib/utils";
import "./nav-icons.css";

/**
 * The side menu's icons, each with its own small movement (owner, 2026-12-23, from a
 * reference video): the tick redraws itself, a page turns, the bell rings. At rest they
 * look exactly like the Lucide icons they replace (same shapes, Lucide ISC licence);
 * the parts are only split up and named so nav-icons.css can move them.
 *
 * Parts with "ni-extra" are hidden at rest and seen only during the movement.
 */
export type NavIconProps = {
  className?: string;
  strokeWidth?: number;
  "aria-hidden"?: boolean;
};

function navIcon(name: string, parts: ReactNode) {
  function NavIcon({ className, strokeWidth = 2, ...rest }: NavIconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("ni", `ni-${name}`, className)}
        {...rest}
      >
        {parts}
      </svg>
    );
  }
  NavIcon.displayName = `NavIcon(${name})`;
  return NavIcon;
}

export const HomeIcon = navIcon(
  "home",
  <g className="ni-all">
    <path className="ni-door" d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
    <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </g>,
);

export const TasksIcon = navIcon(
  "tasks",
  <g className="ni-all">
    <path d="M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344" />
    <path className="ni-draw" pathLength={1} d="m9 11 3 3L22 4" />
  </g>,
);

export const InboxIcon = navIcon(
  "inbox",
  <>
    <rect className="ni-extra ni-letter" x="9" y="6" width="6" height="4" rx="0.8" />
    <g className="ni-all">
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </g>
  </>,
);

export const CalendarIcon = navIcon(
  "calendar",
  <>
    <path className="ni-ring" d="M8 2v3" />
    <path className="ni-ring" d="M16 2v3" />
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M3 9h18" />
    <path className="ni-day" d="M8 13h.01" />
    <path className="ni-day" d="M12 13h.01" />
    <path className="ni-day" d="M16 13h.01" />
    <path className="ni-day" d="M8 17h.01" />
    <path className="ni-day" d="M12 17h.01" />
    <path className="ni-day" d="M16 17h.01" />
  </>,
);

export const TrackersIcon = navIcon(
  "trackers",
  <>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path className="ni-bar" d="M8 7v7" />
    <path className="ni-bar" d="M12 7v4" />
    <path className="ni-bar" d="M16 7v9" />
  </>,
);

export const AnalyticsIcon = navIcon(
  "analytics",
  <>
    <path d="M3 3v16a2 2 0 0 0 2 2h16" />
    <path className="ni-bar" d="M8 17v-3" />
    <path className="ni-bar" d="M13 17V5" />
    <path className="ni-bar" d="M18 17V9" />
  </>,
);

export const AssistantIcon = navIcon(
  "assistant",
  <g className="ni-all">
    <path className="ni-antenna" d="M12 8V4H8" />
    <rect width="16" height="12" x="4" y="8" rx="2" />
    <path d="M2 14h2" />
    <path d="M20 14h2" />
    <path className="ni-eye" d="M15 13v2" />
    <path className="ni-eye" d="M9 13v2" />
  </g>,
);

export const ReportsIcon = navIcon(
  "reports",
  <>
    <path className="ni-bar" d="M5 21v-6" />
    <path className="ni-bar" d="M12 21V3" />
    <path className="ni-bar" d="M19 21V9" />
  </>,
);

export const TrainingsIcon = navIcon(
  "trainings",
  <>
    <g className="ni-cap">
      <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
      <path className="ni-tassel" d="M22 10v6" />
    </g>
    <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
  </>,
);

export const MessagesIcon = navIcon(
  "messages",
  <g className="ni-all">
    <path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />
    <path className="ni-extra ni-dot" d="M8 12h.01" />
    <path className="ni-extra ni-dot" d="M12 12h.01" />
    <path className="ni-extra ni-dot" d="M16 12h.01" />
  </g>,
);

export const NotesIcon = navIcon(
  "notes",
  <>
    <path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4" />
    <path d="M2 6h4" />
    <path d="M2 10h4" />
    <path d="M2 14h4" />
    <path d="M2 18h4" />
    <path
      className="ni-extra ni-ink"
      pathLength={1}
      d="M9 18c1-1.6 2-1.6 2.6 0s1.6 1.6 2.6 0 1.4-1 1.8 0"
    />
    <path
      className="ni-pen"
      d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"
    />
  </>,
);

export const DocsIcon = navIcon(
  "docs",
  <>
    <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />
    <path className="ni-fold" d="M14 2v5a1 1 0 0 0 1 1h5" />
    <path className="ni-line" pathLength={1} d="M8 9h2" />
    <path className="ni-line" pathLength={1} d="M8 13h8" />
    <path className="ni-line" pathLength={1} d="M8 17h8" />
  </>,
);

export const SopsIcon = navIcon(
  "sops",
  <>
    <path d="M12 5v16" />
    <path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" />
    <path className="ni-extra ni-page" d="M12 5a5 5 0 0 1 4-2h4v14h-4a5 5 0 0 0-4 2" />
  </>,
);

export const NewsIcon = navIcon(
  "news",
  <g className="ni-all">
    <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2" />
    <rect className="ni-photo" width="8" height="4" x="10" y="6" rx="1" />
    <path className="ni-line" pathLength={1} d="M10 14h8" />
    <path className="ni-line" pathLength={1} d="M10 18h5" />
  </g>,
);

export const MeIcon = navIcon(
  "me",
  <>
    <circle className="ni-head" cx="12" cy="8" r="5" />
    <path className="ni-body" d="M20 21a8 8 0 0 0-16 0" />
  </>,
);

export const AutomationsIcon = navIcon(
  "automations",
  <>
    <path className="ni-extra ni-spark" d="M4 4 2.5 2.5" />
    <path className="ni-extra ni-spark" d="m20 20 1.5 1.5" />
    <path className="ni-extra ni-spark" d="M20.5 5.5 22 4.5" />
    <path className="ni-extra ni-spark" d="M3.5 18.5 2 19.5" />
    <path
      className="ni-bolt"
      d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z"
    />
  </>,
);

export const GuideIcon = navIcon(
  "guide",
  <>
    <circle cx="12" cy="12" r="10" />
    <path className="ni-draw" pathLength={1} d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
    <path className="ni-point" d="M12 17h.01" />
  </>,
);

export const SearchIcon = navIcon(
  "search",
  <g className="ni-all">
    <path d="m21 21-4.34-4.34" />
    <circle cx="11" cy="11" r="8" />
  </g>,
);

export const BellIcon = navIcon(
  "bell",
  <>
    <path className="ni-clapper" d="M10.268 21a2 2 0 0 0 3.464 0" />
    <path
      className="ni-shell"
      d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"
    />
  </>,
);

export const InstallIcon = navIcon(
  "install",
  <>
    <g className="ni-arrow">
      <path d="M12 15V3" />
      <path d="m7 10 5 5 5-5" />
    </g>
    <path className="ni-tray" d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
  </>,
);

export const HideMenuIcon = navIcon(
  "hide",
  <>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M9 3v18" />
    <path className="ni-arrow" d="m16 15-3-3 3-3" />
  </>,
);

export const ShowMenuIcon = navIcon(
  "show",
  <>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M9 3v18" />
    <path className="ni-arrow" d="m14 9 3 3-3 3" />
  </>,
);

/** A little longer than the longest movement in nav-icons.css. */
const PLAY_MS = 1000;

/**
 * Put on the side menu as onPointerOver and onFocus: plays the icon of the link or button
 * just reached, once. It always finishes, even if the pointer has already left, so quickly
 * moving down the menu never cuts an icon off half way.
 */
export function playNavIcon(event: SyntheticEvent<HTMLElement>) {
  const item = (event.target as Element).closest<HTMLElement>("a, button");
  if (!item || item.dataset.play !== undefined || !item.querySelector(".ni")) return;
  const from = (event.nativeEvent as PointerEvent | FocusEvent).relatedTarget;
  if (from instanceof Node && item.contains(from)) return;
  // A mouse click focuses the item too; only the keyboard should play it from focus.
  if (event.type === "focus" && !item.matches(":focus-visible")) return;
  item.dataset.play = "";
  window.setTimeout(() => delete item.dataset.play, PLAY_MS);
}
