import {
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FileVideoCamera,
  Presentation,
  type LucideIcon,
} from "lucide-react";
import { docType, type DocType } from "@/lib/chat-files";
import { cn } from "@/lib/utils";

const LOOK: Record<DocType, { icon: LucideIcon; tone: string }> = {
  pdf: { icon: FileText, tone: "text-red" },
  sheet: { icon: FileSpreadsheet, tone: "text-green" },
  doc: { icon: FileText, tone: "text-tick-read" },
  slides: { icon: Presentation, tone: "text-haldi" },
  archive: { icon: FileArchive, tone: "text-muted" },
  video: { icon: FileVideoCamera, tone: "text-ink" },
  other: { icon: File, tone: "text-muted" },
};

/** A document's icon in its own colour (Excel green, Word blue, PDF red…), like WhatsApp. */
export function FileTypeIcon({
  name,
  mime,
  className,
}: {
  name: string;
  mime: string;
  className?: string;
}) {
  const { icon: Icon, tone } = LOOK[docType(name, mime)];
  return <Icon className={cn("shrink-0", tone, className)} aria-hidden />;
}
