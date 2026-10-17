/**
 * Makes phone photos small before sending (like WhatsApp): longest side 1600 px,
 * JPEG quality 0.82 — usually 200–500 KB instead of 3–5 MB. GIFs and photos the
 * browser cannot read (e.g. HEIC on some phones) are sent as they are.
 */
const MAX_SIDE = 1600;

export async function shrinkImage(file: File): Promise<{ blob: Blob; name: string }> {
  const type = file.type.toLowerCase();
  if (
    !type.startsWith("image/") ||
    type === "image/gif" ||
    typeof createImageBitmap !== "function"
  ) {
    return { blob: file, name: file.name };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 500_000) {
      bitmap.close();
      return { blob: file, name: file.name };
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob: file, name: file.name };
    ctx.fillStyle = "#ffffff"; // transparent PNGs get a white background in JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!blob || blob.size >= file.size) return { blob: file, name: file.name };
    return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg" };
  } catch {
    return { blob: file, name: file.name };
  }
}
