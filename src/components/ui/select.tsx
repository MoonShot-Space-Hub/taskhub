"use client";

import { Check, ChevronDown } from "lucide-react";
import { Select as RSelect } from "radix-ui";
import {
  Children,
  createContext,
  Fragment,
  useContext,
  isValidElement,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { inputClass } from "@/components/ui/field-class";

type Option = { value: string; label: ReactNode; disabled: boolean };

/** Read the <option> children (also inside fragments / mapped arrays). */
function readOptions(children: ReactNode): Option[] {
  const out: Option[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{
      value?: string | number;
      children?: ReactNode;
      disabled?: boolean;
    }>;
    if (el.type === Fragment) {
      out.push(...readOptions(el.props.children));
      return;
    }
    if (el.type !== "option") return;
    const label = el.props.children;
    out.push({
      value: String(el.props.value ?? (typeof label === "string" ? label : "")),
      label,
      disabled: Boolean(el.props.disabled),
    });
  });
  return out;
}

/** The visible label of the Field around a dropdown, so the dropdown is announced by
 * it (a <label> around a button doesn't name it reliably). */
const FieldLabel = createContext<string | undefined>(undefined);
export function FieldLabelProvider({ label, children }: { label: string; children: ReactNode }) {
  return <FieldLabel.Provider value={label}>{children}</FieldLabel.Provider>;
}

// Radix doesn't allow an item whose value is "" ("All departments", "Everyone"…), so
// that one value travels under a stand-in name and is turned back into "" on change.
const EMPTY = "__empty__";

/**
 * The app's dropdown (owner, 2026-12-16: "drop down is still not properly according to
 * the UI/UX"): the closed box looks like every other field, and the open list is the
 * app's own card — rounded, the app's colours, a tick on the chosen line, large
 * touch-friendly rows — instead of the phone's or browser's plain grey list.
 *
 * Used exactly like a native <select> (value + onChange(e.target.value) + <option>
 * children), so every screen got the new look without changing. An <option value=""
 * disabled> becomes the grey placeholder shown before anything is picked.
 */
export function Select({
  value,
  onChange,
  children,
  className,
  disabled,
  required,
  name,
  id,
  heading,
  label,
  "aria-label": ariaLabel,
}: {
  value?: string | number | readonly string[];
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void;
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  "aria-label"?: string;
  /** A title at the top of the open list ("Select department"), saying what is picked. */
  heading?: string;
  /** Always shown inside the closed box, before the choice ("Department · Sales"),
   *  so a new person sees at once what each dropdown is for. */
  label?: string;
}) {
  const fieldLabel = useContext(FieldLabel);
  const options = readOptions(children);
  const placeholder = options.find((o) => o.value === "" && o.disabled);
  const items = options.filter((o) => o !== placeholder);
  const current = value === undefined ? "" : String(value);
  const hasEmptyItem = items.some((o) => o.value === "");
  const radixValue = current === "" ? (hasEmptyItem ? EMPTY : "") : current;

  return (
    <RSelect.Root
      value={radixValue}
      onValueChange={(v) => {
        const next = v === EMPTY ? "" : v;
        onChange?.({
          target: { value: next, name },
          currentTarget: { value: next, name },
        } as unknown as ChangeEvent<HTMLSelectElement>);
      }}
      disabled={disabled}
      required={required}
      name={name}
    >
      <RSelect.Trigger
        id={id}
        aria-label={ariaLabel ?? fieldLabel}
        className={cn(
          inputClass,
          "group flex cursor-pointer items-center justify-between gap-2 text-left",
          "hover:border-[color-mix(in_srgb,var(--ink)_35%,var(--line))] disabled:cursor-not-allowed disabled:opacity-60",
          "data-[placeholder]:text-muted data-[state=open]:border-ink data-[state=open]:ring-2 data-[state=open]:ring-ink/20",
          className,
        )}
      >
        <span className="min-w-0 truncate">
          {label && <span className="mr-1.5 text-xs font-semibold text-muted">{label}</span>}
          <RSelect.Value placeholder={placeholder?.label ?? "—"} />
        </span>
        <RSelect.Icon asChild>
          <ChevronDown
            className="size-4 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180"
            aria-hidden
          />
        </RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content
          position="popper"
          sideOffset={6}
          collisionPadding={8}
          className="z-[60] max-h-[min(var(--radix-select-content-available-height),22rem)] max-w-[calc(100vw-1rem)] min-w-[max(var(--radix-select-trigger-width),10rem)] overflow-hidden rounded-xl border border-line bg-surface text-text shadow-[0_12px_32px_rgba(15,23,42,0.18)] data-[state=open]:animate-fade-in"
        >
          <RSelect.ScrollUpButton className="flex h-6 items-center justify-center text-muted">
            <ChevronDown className="size-4 rotate-180" aria-hidden />
          </RSelect.ScrollUpButton>
          <RSelect.Viewport className="p-1">
            <RSelect.Group>
              {heading && (
                <RSelect.Label className="px-3 pt-1.5 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">
                  {heading}
                </RSelect.Label>
              )}
              {items.map((o) => (
                <RSelect.Item
                  key={o.value === "" ? EMPTY : o.value}
                  value={o.value === "" ? EMPTY : o.value}
                  disabled={o.disabled}
                  className={cn(
                    "relative flex min-h-11 cursor-pointer items-center rounded-lg py-2 pr-9 pl-3 text-base [overflow-wrap:anywhere] outline-none select-none lg:min-h-10 lg:text-sm",
                    "data-[highlighted]:bg-[color-mix(in_srgb,var(--ink)_9%,var(--surface))] data-[highlighted]:text-text",
                    "data-[state=checked]:font-semibold data-[state=checked]:text-ink",
                    "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
                  )}
                >
                  <RSelect.ItemText>{o.label}</RSelect.ItemText>
                  <RSelect.ItemIndicator className="absolute right-3 inline-flex items-center">
                    <Check className="size-4" aria-hidden />
                  </RSelect.ItemIndicator>
                </RSelect.Item>
              ))}
            </RSelect.Group>
          </RSelect.Viewport>
          <RSelect.ScrollDownButton className="flex h-6 items-center justify-center text-muted">
            <ChevronDown className="size-4" aria-hidden />
          </RSelect.ScrollDownButton>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}
