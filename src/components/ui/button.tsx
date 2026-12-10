import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Every button is at least 44px tall (golden rule 10).
const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-[color,background-color,transform] motion-safe:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-ink bg-[linear-gradient(145deg,var(--ink-light)_0%,var(--ink)_50%,var(--ink-dark)_100%)] text-ink-foreground shadow-[0_4px_10px_rgba(37,72,216,0.18),inset_0_1px_0_rgba(255,255,255,0.25)] hover:brightness-105 active:brightness-95",
        secondary:
          "border border-line bg-[linear-gradient(145deg,var(--surface)_0%,var(--surface-sunken)_100%)] text-text shadow-[0_2px_6px_rgba(30,58,138,0.06)] hover:brightness-95",
        ghost: "text-text hover:bg-sunken",
        danger: "border border-line bg-surface text-red hover:bg-sunken",
      },
      size: {
        default: "",
        lg: "min-h-14 rounded-2xl px-6 text-lg",
        /** Small buttons inside cards (still easy to tap: 36px). */
        sm: "min-h-9 pointer-coarse:min-h-11 gap-1.5 rounded-lg px-3 text-sm [&_svg]:size-4",
        icon: "size-11 px-0",
      },
      block: { true: "w-full" },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, block, asChild, ...props }: ButtonProps) {
  const Component = asChild ? Slot.Root : "button";
  return (
    <Component className={cn(buttonVariants({ variant, size, block }), className)} {...props} />
  );
}

export { buttonVariants };
