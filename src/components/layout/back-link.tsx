import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

/**
 * The "← Back" link at the top of an inner page. `data-back-link` lets `BackNav`
 * send it to the page the person really came from (and makes Esc press it); `href`
 * is where it goes when there is no earlier page (opened from a link or a reload).
 */
export async function BackLink({
  href,
  label,
  className,
}: {
  href: string;
  label?: string;
  className?: string;
}) {
  const tc = await getTranslations("common");
  return (
    <Link
      href={href}
      data-back-link
      className={cn(
        "mb-2 inline-flex min-h-11 items-center gap-2 self-start text-muted hover:text-text",
        className,
      )}
    >
      <ArrowLeft className="size-5" aria-hidden /> {label ?? tc("back")}
    </Link>
  );
}
