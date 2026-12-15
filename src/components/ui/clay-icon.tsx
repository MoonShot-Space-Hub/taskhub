import { cloneElement, type ReactElement, type ReactNode, type SVGProps } from "react";
import { PAGE_COLORS, type PageKey, shade } from "@/lib/page-theme";

/**
 * Soft 3D "clay" header icons (owner, 2026-12-12, from a reference image + the
 * approved Messages / Tasks / Calendar samples): a puffy white body, the same shape
 * in the page's colour sitting behind it, raised details in that colour with a soft
 * coloured glow, and a faint shadow on the floor. One colour per page
 * (`PAGE_COLORS`) — never a second hue — so every icon matches its own banner.
 * Hand-drawn SVG: sharp at any size and a few hundred bytes each.
 */
export function ClayIcon({ page, className }: { page: PageKey; className?: string }) {
  const c = PAGE_COLORS[page];
  // One header per page, so the page key alone keeps gradient ids unique.
  const id = `clay-${page}`;
  const u = (part: string) => `url(#${id}-${part})`;
  const paint: Paint = {
    body: u("body"),
    back: u("back"),
    d: u("d"),
    l: u("l"),
    pale: shade(c, 0.72),
    lift: u("lift"),
  };
  return (
    <svg viewBox="0 0 170 200" className={className} aria-hidden focusable="false">
      <defs>
        <radialGradient id={`${id}-body`} cx="38%" cy="28%" r="85%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor={shade(c, 0.94)} />
          <stop offset="1" stopColor={shade(c, 0.78)} />
        </radialGradient>
        <linearGradient id={`${id}-back`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(c, 0.12)} />
          <stop offset="1" stopColor={shade(c, -0.3)} />
        </linearGradient>
        <linearGradient id={`${id}-d`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(c, 0.3)} />
          <stop offset="1" stopColor={shade(c, -0.18)} />
        </linearGradient>
        <linearGradient id={`${id}-l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(c, 0.55)} />
          <stop offset="1" stopColor={shade(c, 0.15)} />
        </linearGradient>
        <radialGradient id={`${id}-floor`}>
          <stop offset="0" stopColor="#000" stopOpacity="0.22" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}-lift`} x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow
            dx="0"
            dy="3"
            stdDeviation="3"
            floodColor={shade(c, -0.2)}
            floodOpacity="0.4"
          />
        </filter>
      </defs>
      <ellipse cx="80" cy="188" rx="58" ry="7" fill={u("floor")} />
      {DRAW[page](paint)}
    </svg>
  );
}

type Paint = { body: string; back: string; d: string; l: string; pale: string; lift: string };

/** The coloured back layer (offset down-left) and the white body, from one shape. */
function slab(p: Paint, shape: ReactElement<SVGProps<SVGElement>>): ReactNode {
  return (
    <>
      {cloneElement(shape, { fill: p.back, transform: "translate(-9 12)" })}
      {cloneElement(shape, { fill: p.body })}
    </>
  );
}

const bar = (p: Paint, x: number, y: number, w: number, fill = p.d, h = 13) => (
  <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} filter={p.lift} />
);
const stroke = (p: Paint, d: string, w = 15, color = p.d) => (
  <path
    d={d}
    fill="none"
    stroke={color}
    strokeWidth={w}
    strokeLinecap="round"
    strokeLinejoin="round"
    filter={p.lift}
  />
);

// Shared shapes.
const card = <rect x="30" y="34" width="110" height="128" rx="26" />;
const square = <rect x="26" y="38" width="118" height="122" rx="28" />;
const disc = <circle cx="85" cy="98" r="62" />;
const bubble = (
  <path d="M22 82 C22 42 52 22 88 22 C126 22 154 44 154 82 C154 104 146 118 140 126 L148 152 L118 140 C108 144 98 146 88 146 C52 146 22 124 22 82Z" />
);
const shield = (
  <path d="M85 26 L142 46 Q146 48 146 52 L146 94 Q146 140 85 166 Q24 140 24 94 L24 52 Q24 48 28 46 Z" />
);
const tray = <rect x="24" y="76" width="122" height="88" rx="26" />;

const calendarTop = (p: Paint) => (
  <>
    <path d="M24 72 L24 62 Q24 36 50 36 L118 36 Q144 36 144 62 L144 72 Z" fill={p.d} />
    {bar(p, 50, 22, 12, p.l, 28)}
    {bar(p, 106, 22, 12, p.l, 28)}
  </>
);
const calendarBody = <rect x="24" y="36" width="120" height="124" rx="26" />;

const person = (p: Paint, cx: number, cy: number, r: number, fill = p.d) => (
  <g filter={p.lift}>
    <circle cx={cx} cy={cy} r={r} fill={fill} />
    <path
      d={`M${cx - r * 1.7} ${cy + r * 3} Q${cx - r * 1.7} ${cy + r * 1.3} ${cx} ${cy + r * 1.3} Q${cx + r * 1.7} ${cy + r * 1.3} ${cx + r * 1.7} ${cy + r * 3} Z`}
      fill={fill}
    />
  </g>
);

const DRAW: Record<PageKey, (p: Paint) => ReactNode> = {
  home: (p) => (
    <>
      {slab(
        p,
        <path d="M34 92 L85 50 L136 92 L136 148 Q136 162 122 162 L48 162 Q34 162 34 148 Z" />,
      )}
      {stroke(p, "M22 92 L85 38 L148 92", 17)}
      <rect x="70" y="112" width="30" height="50" rx="13" fill={p.l} filter={p.lift} />
    </>
  ),
  tasks: (p) => (
    <>
      {slab(p, card)}
      {bar(p, 58, 24, 54, p.d, 20)}
      {stroke(p, "M54 100 L76 122 L118 76", 16)}
    </>
  ),
  calendar: (p) => (
    <>
      {slab(p, calendarBody)}
      {calendarTop(p)}
      {[58, 84, 110].map((x, i) => (
        <circle
          key={`a${x}`}
          cx={x}
          cy="100"
          r="8"
          fill={i === 2 ? p.d : p.pale}
          filter={i === 2 ? p.lift : undefined}
        />
      ))}
      {[58, 84, 110].map((x, i) => (
        <circle
          key={`b${x}`}
          cx={x}
          cy="128"
          r="8"
          fill={i === 1 ? p.l : p.pale}
          filter={i === 1 ? p.lift : undefined}
        />
      ))}
    </>
  ),
  history: (p) => (
    <>
      {slab(p, disc)}
      {stroke(p, "M85 62 L85 98 L110 114", 14)}
      <circle cx="85" cy="98" r="9" fill={p.l} filter={p.lift} />
      {[
        [85, 48],
        [135, 98],
        [85, 148],
        [35, 98],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill={p.pale} />
      ))}
    </>
  ),
  projects: (p) => (
    <>
      {slab(
        p,
        <path d="M24 60 Q24 42 42 42 L68 42 Q78 42 84 50 L90 58 L128 58 Q146 58 146 76 L146 144 Q146 162 128 162 L42 162 Q24 162 24 144 Z" />,
      )}
      <path d="M24 60 Q24 42 42 42 L68 42 Q78 42 84 50 L90 58 L60 58 Q40 58 24 72 Z" fill={p.d} />
      {bar(p, 46, 96, 78)}
      {bar(p, 46, 120, 50, p.l)}
    </>
  ),
  taskImport: (p) => (
    <>
      {slab(p, card)}
      {stroke(p, "M85 54 L85 108", 14)}
      {stroke(p, "M64 90 L85 112 L106 90", 14)}
      {bar(p, 54, 130, 62, p.l)}
    </>
  ),
  messages: (p) => (
    <>
      {slab(p, bubble)}
      {bar(p, 58, 58, 68)}
      {bar(p, 44, 80, 82)}
      {bar(p, 80, 102, 46, p.l)}
    </>
  ),
  notes: (p) => (
    <>
      {slab(p, <rect x="30" y="34" width="104" height="128" rx="24" />)}
      {bar(p, 52, 64, 58)}
      {bar(p, 52, 88, 58)}
      {bar(p, 52, 112, 34)}
      <rect
        x="114"
        y="82"
        width="18"
        height="78"
        rx="9"
        fill={p.l}
        filter={p.lift}
        transform="rotate(32 123 121)"
      />
    </>
  ),
  docs: (p) => (
    <>
      {slab(
        p,
        <path d="M54 30 L104 30 L140 66 L140 148 Q140 162 126 162 L54 162 Q40 162 40 148 L40 44 Q40 30 54 30 Z" />,
      )}
      <path d="M104 30 L104 56 Q104 66 114 66 L140 66 Z" fill={p.d} filter={p.lift} />
      {bar(p, 58, 88, 64)}
      {bar(p, 58, 110, 64)}
      {bar(p, 58, 132, 40, p.l)}
    </>
  ),
  sops: (p) => (
    <>
      {slab(
        p,
        <path d="M16 56 Q50 38 85 56 Q120 38 154 56 L154 150 Q120 132 85 150 Q50 132 16 150 Z" />,
      )}
      {stroke(p, "M85 58 L85 146", 9)}
      {bar(p, 32, 80, 40, p.d, 11)}
      {bar(p, 32, 102, 40, p.l, 11)}
      {bar(p, 98, 80, 40, p.d, 11)}
      {bar(p, 98, 102, 40, p.l, 11)}
    </>
  ),
  trainings: (p) => (
    <>
      {slab(p, <rect x="44" y="90" width="82" height="66" rx="22" />)}
      <path d="M85 38 L158 72 L85 106 L12 72 Z" fill={p.d} filter={p.lift} strokeLinejoin="round" />
      {stroke(p, "M142 78 L142 120", 6, p.l)}
      <circle cx="142" cy="126" r="9" fill={p.l} filter={p.lift} />
    </>
  ),
  me: (p) => (
    <>
      <path d="M26 168 Q26 112 85 112 Q144 112 144 168 Z" fill={p.d} filter={p.lift} />
      {slab(p, <circle cx="85" cy="70" r="36" />)}
      <circle cx="85" cy="144" r="9" fill={p.l} />
    </>
  ),
  workCalendar: (p) => (
    <>
      {slab(p, calendarBody)}
      {calendarTop(p)}
      {stroke(p, "M60 114 L78 132 L112 96", 14, p.l)}
    </>
  ),
  people: (p) => (
    <>
      {slab(p, square)}
      {person(p, 64, 76, 15, p.l)}
      {person(p, 106, 82, 15)}
    </>
  ),
  guide: (p) => (
    <>
      {slab(p, disc)}
      {stroke(p, "M64 78 Q64 54 86 54 Q108 54 108 75 Q108 90 88 98 L88 108", 16)}
      <circle cx="88" cy="132" r="10" fill={p.l} filter={p.lift} />
    </>
  ),
  analytics: (p) => (
    <>
      {slab(p, square)}
      {bar(p, 48, 104, 20, p.l, 38)}
      {bar(p, 75, 80, 20, p.d, 62)}
      {bar(p, 102, 58, 20, p.d, 84)}
    </>
  ),
  inbox: (p) => (
    <>
      <rect x="48" y="28" width="74" height="64" rx="12" fill={p.d} filter={p.lift} />
      {bar(p, 62, 44, 46, p.pale, 10)}
      {slab(p, tray)}
      {bar(p, 50, 104, 70, p.l, 16)}
    </>
  ),
  routine: (p) => (
    <>
      {slab(p, disc)}
      {stroke(p, "M52 92 A34 34 0 0 1 112 74", 13)}
      {stroke(p, "M100 62 L114 74 L98 84", 11)}
      {stroke(p, "M118 104 A34 34 0 0 1 58 122", 13, p.l)}
      {stroke(p, "M70 134 L56 122 L72 112", 11, p.l)}
    </>
  ),
  tools: (p) => (
    <>
      {slab(p, square)}
      {stroke(p, "M60 136 L104 84", 18)}
      <circle cx="110" cy="74" r="22" fill={p.d} filter={p.lift} />
      <circle cx="120" cy="64" r="10" fill={p.body} />
      <circle cx="60" cy="136" r="6" fill={p.l} />
    </>
  ),
  trackers: (p) => (
    <>
      {slab(p, square)}
      {bar(p, 44, 60, 22, p.d, 70)}
      {bar(p, 74, 60, 22, p.l, 48)}
      {bar(p, 104, 60, 22, p.d, 86)}
    </>
  ),
  admin: (p) => (
    <>
      {slab(p, shield)}
      {stroke(p, "M60 98 L78 116 L112 80", 15)}
    </>
  ),
  adminAccess: (p) => (
    <>
      {slab(p, shield)}
      {/* A padlock: shackle, body, keyhole. */}
      {stroke(p, "M70 88 L70 74 A15 15 0 0 1 100 74 L100 88", 10, p.l)}
      <rect x="58" y="86" width="54" height="44" rx="12" fill={p.d} filter={p.lift} />
      <circle cx="85" cy="104" r="6" fill={p.pale} />
      <rect x="82" y="106" width="6" height="12" rx="3" fill={p.pale} />
    </>
  ),
  adminAnnouncements: (p) => (
    <>
      {slab(p, square)}
      {/* A megaphone facing right, with two sound waves. */}
      <path
        d="M44 84 L96 60 Q106 56 106 66 L106 130 Q106 140 96 136 L44 112 Z"
        fill={p.d}
        filter={p.lift}
        strokeLinejoin="round"
      />
      <rect x="36" y="82" width="20" height="32" rx="8" fill={p.l} filter={p.lift} />
      {stroke(p, "M54 114 L60 138", 10, p.l)}
      {stroke(p, "M118 84 Q126 98 118 112", 7)}
      {stroke(p, "M128 74 Q142 98 128 122", 7, p.l)}
    </>
  ),
  adminImport: (p) => (
    <>
      {slab(p, card)}
      {stroke(p, "M85 112 L85 58", 14)}
      {stroke(p, "M64 78 L85 56 L106 78", 14)}
      {bar(p, 54, 130, 62, p.l)}
    </>
  ),
  adminStorage: (p) => (
    <>
      {slab(p, <rect x="34" y="32" width="102" height="130" rx="30" />)}
      {[60, 92, 124].map((y, i) => (
        <g key={y}>
          {bar(p, 52, y, 46, i === 1 ? p.l : p.d, 14)}
          <circle cx="114" cy={y + 7} r="7" fill={p.pale} />
        </g>
      ))}
    </>
  ),
  adminTrainings: (p) => (
    <>
      {slab(p, card)}
      {bar(p, 58, 24, 54, p.d, 20)}
      {bar(p, 50, 72, 70, p.pale)}
      {bar(p, 50, 72, 52)}
      {bar(p, 50, 100, 70, p.pale)}
      {bar(p, 50, 100, 30, p.l)}
      {bar(p, 50, 128, 70, p.pale)}
      {bar(p, 50, 128, 62)}
    </>
  ),
  adminUsage: (p) => (
    <>
      {slab(p, disc)}
      <path
        d="M45 118 A42 42 0 0 1 125 118"
        fill="none"
        stroke={p.pale}
        strokeWidth="13"
        strokeLinecap="round"
      />
      {stroke(p, "M45 118 A42 42 0 0 1 104 80", 13)}
      {stroke(p, "M85 118 L108 90", 9, p.l)}
      <circle cx="85" cy="118" r="9" fill={p.d} filter={p.lift} />
    </>
  ),
  adminPeople: (p) => (
    <>
      {slab(p, square)}
      {person(p, 76, 70, 17)}
      <circle cx="120" cy="126" r="18" fill={p.l} filter={p.lift} />
      {stroke(p, "M120 116 L120 136 M110 126 L130 126", 6, p.body)}
    </>
  ),
  news: (p) => (
    <>
      {slab(p, <rect x="22" y="40" width="126" height="118" rx="24" />)}
      {bar(p, 40, 58, 90, p.d, 16)}
      <rect x="40" y="88" width="38" height="38" rx="10" fill={p.l} filter={p.lift} />
      {bar(p, 88, 90, 42, p.d, 11)}
      {bar(p, 88, 110, 42, p.l, 11)}
      {bar(p, 40, 136, 90, p.l, 11)}
    </>
  ),
};
