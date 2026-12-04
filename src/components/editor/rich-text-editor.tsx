"use client";

import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import {
  Bold,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Pilcrow,
  Redo2,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { DOC_IMAGE_MAX_BYTES, DOC_IMAGE_TYPES, isValidDocLink } from "@/lib/rich-doc";
import { cn } from "@/lib/utils";

/** Tiptap's own Image node, plus a `data-temp-id` so a picture inserted during this
 * composition (not yet uploaded anywhere) can be found again at Save time — see
 * `resolveDocImages` in `src/lib/rich-doc.ts`. Removed automatically once the real
 * server-side sanitizer runs, since it isn't in that function's attribute allowlist. */
const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tempId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-temp-id"),
        renderHTML: (attrs: { tempId?: string | null }) =>
          attrs.tempId ? { "data-temp-id": attrs.tempId } : {},
      },
    };
  },
});

function ToolbarButton({
  label,
  icon,
  onClick,
  active = false,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn("px-2", active && "bg-sunken text-ink")}
    >
      {icon}
    </Button>
  );
}

/**
 * The one rich-text editor shared by Trainings and SOPs (owner, 2026-12-04): Normal
 * text / H1 / H2, Bold, Italic, Underline, bullet and numbered lists, images, links,
 * undo/redo — nothing else. Paste from Word/Google Docs keeps only what this small
 * schema can represent; everything else is dropped by Tiptap itself, the same way
 * typing an unsupported tag by hand would be. A picture is never uploaded the moment
 * it's inserted — `onImageAdded` just records the file against a temporary id, and
 * the real upload happens once, at Save (so a half-written draft never becomes
 * visible to a whole department through a picture alone). `content` only ever seeds
 * the editor once, on mount — after that the caller's own state (kept in sync through
 * `onChange`) is the one source of truth, which is what lets Preview/Back to edit
 * switch freely with nothing lost.
 */
export function RichTextEditor({
  content,
  onChange,
  onImageAdded,
  placeholder,
  disabled,
}: {
  content: string;
  onChange: (html: string) => void;
  onImageAdded: (tempId: string, file: File) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const t = useTranslations("richEditor");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const insertImageFile = (editor: Editor, file: File) => {
    if (!(DOC_IMAGE_TYPES as readonly string[]).includes(file.type)) return;
    if (file.size > DOC_IMAGE_MAX_BYTES) return;
    const tempId = crypto.randomUUID();
    const src = URL.createObjectURL(file);
    // `tempId` is this file's own extra attribute (see DocImage above) — the base
    // Image extension's own command type doesn't know about it.
    const attrs = { src, tempId };
    editor.chain().focus().setImage(attrs).run();
    onImageAdded(tempId, file);
  };

  const editor = useEditor({
    extensions: [
      // Only what the toolbar below offers: StarterKit also bundles strike, inline
      // code, code blocks, blockquotes and a horizontal rule, none of which this
      // small schema allows — left on, a markdown shortcut (``` , > , --- …) could
      // still produce one, which the server's own sanitizer would then have to drop.
      StarterKit.configure({
        heading: { levels: [1, 2] },
        strike: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: false,
          HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
        },
      }),
      DocImage.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({ placeholder }),
    ],
    content,
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: { class: "doc-editor-content focus:outline-none" },
      handlePaste(_view, event) {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (files.length === 0) return false;
        event.preventDefault();
        files.forEach((f) => insertImageFile(editor!, f));
        return true;
      },
      handleDrop(_view, event) {
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (files.length === 0) return false;
        event.preventDefault();
        files.forEach((f) => insertImageFile(editor!, f));
        return true;
      },
      // Word/Google Docs sometimes embed a picture as a data: URI right inside the
      // pasted HTML — this editor never stores a base64 picture permanently (so it's
      // dropped here, the same way paste already drops anything else outside the
      // schema), while a picture copied on its own (Ctrl+V of a screenshot, or a
      // dragged file) still comes in through the file-based path above.
      transformPastedHTML: (html) => html.replace(/<img\b[^>]*src="data:[^"]*"[^>]*>/gi, ""),
    },
  });

  if (!editor) return null;

  const addLink = () => {
    const url = linkUrl.trim();
    if (!isValidDocLink(url) || !url) return setLinkError(true);
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    setLinkOpen(false);
    setLinkUrl("");
    setLinkError(false);
  };

  return (
    <div className="flex flex-col rounded-lg border border-line bg-surface">
      <div
        className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-line bg-paper p-1 dark:bg-[color-mix(in_oklab,var(--color-paper)_60%,black)]"
        role="toolbar"
        aria-label={t("toolbar")}
      >
        <ToolbarButton
          label={t("normalText")}
          icon={<Pilcrow className="size-4" />}
          onClick={() => editor.chain().focus().setParagraph().run()}
        />
        <ToolbarButton
          label={t("heading1")}
          icon={<Heading1 className="size-4" />}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={editor.isActive("heading", { level: 1 })}
        />
        <ToolbarButton
          label={t("heading2")}
          icon={<Heading2 className="size-4" />}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor.isActive("heading", { level: 2 })}
        />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <ToolbarButton
          label={t("bold")}
          icon={<Bold className="size-4" />}
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive("bold")}
        />
        <ToolbarButton
          label={t("italic")}
          icon={<Italic className="size-4" />}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive("italic")}
        />
        <ToolbarButton
          label={t("underline")}
          icon={<UnderlineIcon className="size-4" />}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          active={editor.isActive("underline")}
        />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <ToolbarButton
          label={t("bulletList")}
          icon={<List className="size-4" />}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive("bulletList")}
        />
        <ToolbarButton
          label={t("numberedList")}
          icon={<ListOrdered className="size-4" />}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive("orderedList")}
        />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <ToolbarButton
          label={t("insertImage")}
          icon={<ImageIcon className="size-4" />}
          onClick={() => fileInput.current?.click()}
        />
        <input
          ref={fileInput}
          type="file"
          accept={DOC_IMAGE_TYPES.join(",")}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) insertImageFile(editor, file);
            e.target.value = "";
          }}
        />
        <ToolbarButton
          label={t("insertLink")}
          icon={<LinkIcon className="size-4" />}
          onClick={() => {
            setLinkUrl(editor.getAttributes("link").href ?? "");
            setLinkError(false);
            setLinkOpen((v) => !v);
          }}
          active={editor.isActive("link")}
        />
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <ToolbarButton
          label={t("undo")}
          icon={<Undo2 className="size-4" />}
          onClick={() => editor.chain().focus().undo().run()}
        />
        <ToolbarButton
          label={t("redo")}
          icon={<Redo2 className="size-4" />}
          onClick={() => editor.chain().focus().redo().run()}
        />
      </div>

      {linkOpen && (
        <div className="flex items-center gap-2 border-b border-line bg-paper p-2">
          <Input
            autoFocus
            inputMode="url"
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value);
              setLinkError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLink();
              }
            }}
            placeholder={t("linkPlaceholder")}
            aria-invalid={linkError}
            className="h-9"
          />
          <Button type="button" size="sm" onClick={addLink}>
            {t("addLink")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setLinkOpen(false)}
            aria-label={t("cancel")}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
      {linkError && <p className="px-2 pt-1 text-xs text-red">{t("linkInvalid")}</p>}

      <EditorContent editor={editor} className="min-h-40 px-3 py-2 text-[15px] leading-[1.65]" />
    </div>
  );
}
