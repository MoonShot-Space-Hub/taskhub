"use client";

import { FileText, Link as LinkIcon, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { isValidDocLink } from "@/lib/rich-doc";

/**
 * Optional attachments, shared by the Training and SOP forms (owner, 2026-12-04):
 * two minimal buttons — a field only ever appears once its own button is clicked, so
 * a form with neither attachment shows no empty fields at all.
 */
export function AttachmentsControl({
  pdf,
  onPdfChange,
  hasExistingPdf,
  link,
  onLinkChange,
}: {
  pdf: File | null;
  onPdfChange: (file: File | null) => void;
  hasExistingPdf: boolean;
  link: string;
  onLinkChange: (link: string) => void;
}) {
  const t = useTranslations("richEditor");
  const [pdfOpen, setPdfOpen] = useState(hasExistingPdf || Boolean(pdf));
  const [linkOpen, setLinkOpen] = useState(Boolean(link));
  const [linkError, setLinkError] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {!pdfOpen && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setPdfOpen(true)}>
            <FileText /> {t("addPdf")}
          </Button>
        )}
        {!linkOpen && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setLinkOpen(true)}>
            <LinkIcon /> {t("addLinkAttachment")}
          </Button>
        )}
      </div>

      {pdfOpen && (
        <div className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-ink hover:bg-sunken">
              <Upload className="size-4" aria-hidden />
              {pdf ? pdf.name : hasExistingPdf ? t("replacePdf") : t("choosePdf")}
              <input
                type="file"
                accept="application/pdf"
                className="sr-only"
                onChange={(e) => onPdfChange(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                onPdfChange(null);
                setPdfOpen(false);
              }}
            >
              <X /> {t("removePdf")}
            </Button>
          </span>
          {hasExistingPdf && !pdf && <span className="text-sm text-muted">{t("pdfKept")}</span>}
        </div>
      )}

      {linkOpen && (
        <div className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2">
            <Input
              inputMode="url"
              value={link}
              onChange={(e) => {
                onLinkChange(e.target.value);
                setLinkError(false);
              }}
              onBlur={() => setLinkError(Boolean(link) && !isValidDocLink(link))}
              placeholder={t("linkFieldPlaceholder")}
              aria-invalid={linkError}
              className="h-11 flex-1"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                onLinkChange("");
                setLinkOpen(false);
                setLinkError(false);
              }}
            >
              <X /> {t("removeLink")}
            </Button>
          </span>
          {linkError && <span className="text-sm text-red">{t("linkInvalid")}</span>}
        </div>
      )}
    </div>
  );
}
