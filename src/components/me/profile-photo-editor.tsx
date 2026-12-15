"use client";

import { Camera, ImageUp, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  prepareProfilePhotoAction,
  removeProfilePhotoAction,
  setProfilePhotoAction,
} from "@/app/actions/profile-photo";
import { ConversationAvatar } from "@/components/messages/conversation-avatar";
import { uploadPrepared } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";

const SIDE = 512;

/** Centre-cropped square, 512 px JPEG — a profile photo is only ever shown round. */
async function squarePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    SIDE,
    SIDE,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("no image");
  return blob;
}

/**
 * My profile photo on the Me screen (owner, 2026-12-15: "add dp like whatsapp ... can
 * edit the dp too"). Tap the camera to add or change it; "Remove" goes back to the
 * plain icon. Colleagues see it next to my name in chats.
 */
export function ProfilePhotoEditor({
  meId,
  hasPhoto,
  disabled,
}: {
  meId: string;
  hasPhoto: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("me");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function change(file: File | undefined) {
    if (!file || !file.type.startsWith("image/")) return;
    setBusy(true);
    try {
      const blob = await squarePhoto(file);
      const prepared = await prepareProfilePhotoAction({ mime: "image/jpeg", size: blob.size });
      if (!prepared.ok) throw new Error(prepared.error);
      const { error } = await uploadPrepared(prepared, blob, "image/jpeg");
      if (error) throw error;
      const saved = await setProfilePhotoAction(prepared.path);
      if (!saved.ok) throw new Error(saved.error);
      toast.success(t("photoSaved"));
      router.refresh();
    } catch {
      toast.error(t("photoFailed"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    const result = await removeProfilePhotoAction();
    setBusy(false);
    if (result.ok) {
      toast.success(t("photoRemoved"));
      router.refresh();
    } else toast.error(t("photoFailed"));
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        <ConversationAvatar
          kind="dm"
          personId={meId}
          size={96}
          className={cn(busy && "opacity-60")}
        />
        {!disabled && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="absolute right-0 bottom-0 flex size-11 items-center justify-center rounded-full border-2 border-surface bg-ink text-ink-foreground shadow-sm hover:opacity-90 disabled:opacity-60"
            aria-label={hasPhoto ? t("changePhoto") : t("addPhoto")}
          >
            <Camera className="size-5" aria-hidden />
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void change(e.target.files?.[0])}
        />
      </div>
      {!disabled && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap text-ink hover:bg-sunken"
          >
            <ImageUp className="size-4" aria-hidden />
            {hasPhoto ? t("changePhoto") : t("addPhoto")}
          </button>
          {hasPhoto && (
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap text-muted hover:bg-sunken"
            >
              <Trash2 className="size-4" aria-hidden />
              {t("removePhoto")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
