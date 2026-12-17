import { CircleDot, Keyboard, MessageCircle, Pin, Type } from "lucide-react";

const TIP_ICONS = { pin: Pin, esc: Keyboard, format: Type, unread: CircleDot } as const;
export type HomeTipKey = keyof typeof TIP_ICONS;

/**
 * The right side at bare "/messages", before a chat is picked. No chat opens by
 * itself — not even MV Announcements (owner, 2026-12-17: "after clicking esc nothing
 * should get open... I don't want to open any msg"; this replaces the 2026-12-03
 * auto-open). Pressing Esc in a chat comes back here. A welcome panel with a few
 * plain tips about the chat features, instead of an empty box.
 */
export function MessagesHome({
  heading,
  text,
  tipsTitle,
  tips,
}: {
  heading: string;
  text: string;
  tipsTitle: string;
  tips: { key: HomeTipKey; text: string }[];
}) {
  return (
    <div className="flex h-[calc(100dvh-8.5rem)] items-center justify-center p-4 lg:h-full">
      <div className="glass flex w-full max-w-md animate-fade-in flex-col items-center gap-5 rounded-3xl border border-line px-8 py-10 text-center">
        <span
          className="flex size-20 items-center justify-center rounded-3xl shadow-sm"
          style={{
            background:
              "linear-gradient(140deg, color-mix(in srgb, var(--focus) 85%, white 15%), var(--ink))",
          }}
          aria-hidden
        >
          <MessageCircle className="size-10 text-white" />
        </span>
        <div>
          <h2 className="text-xl font-semibold">{heading}</h2>
          <p className="mt-1.5 text-sm text-muted">{text}</p>
        </div>
        <div className="w-full border-t border-line pt-4 text-left">
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
            {tipsTitle}
          </p>
          <ul className="flex flex-col gap-2">
            {tips.map(({ key, text: tip }) => {
              const Icon = TIP_ICONS[key];
              return (
                <li key={key} className="flex items-start gap-3 text-sm">
                  <span
                    className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--surface) 80%, var(--focus) 20%)",
                      color: "var(--focus)",
                    }}
                    aria-hidden
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="pt-1">{tip}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
