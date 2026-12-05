import { NextResponse, type NextRequest } from "next/server";
import { disposition, servedAs, verifyFileToken } from "@/server/file-token";
import { fileBucket } from "@/server/storage";

/**
 * Files in R2 (see src/server/storage.ts). Every link here is a short-lived signed
 * token handed out only after the app's own permission check:
 *   GET  /api/blob?t=…  opens one file (5 minutes; supports Range for audio/video).
 *   PUT  /api/blob?t=…  uploads one file to the one path the token names (15 minutes,
 *                        size and type fixed by the server, never overwrites).
 */

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  // A stored file can never run as a page of this app.
  "Content-Security-Policy":
    "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'",
};

function notFound() {
  return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  const token = await verifyFileToken(request.nextUrl.searchParams.get("t") ?? "", "dl");
  const bucket = fileBucket();
  if (!token || !bucket) return notFound();
  const object = await bucket.get(token.path, { range: request.headers });
  if (!object) return notFound();

  const { type, inline } = servedAs(object.httpMetadata?.contentType);
  const headers = new Headers(SECURITY_HEADERS);
  headers.set("Content-Type", type);
  headers.set("Content-Disposition", disposition(inline && !token.download, token.name));
  headers.set("Cache-Control", "private, max-age=300");
  headers.set("Accept-Ranges", "bytes");
  headers.set("ETag", object.httpEtag);

  const range = object.range;
  if (range && request.headers.has("range")) {
    const offset =
      range.suffix !== undefined ? Math.max(0, object.size - range.suffix) : (range.offset ?? 0);
    const length =
      range.suffix !== undefined
        ? Math.min(range.suffix, object.size)
        : (range.length ?? object.size - offset);
    headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new NextResponse(object.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(object.size));
  return new NextResponse(object.body, { status: 200, headers });
}

export async function PUT(request: NextRequest) {
  const token = await verifyFileToken(request.nextUrl.searchParams.get("t") ?? "", "up");
  const bucket = fileBucket();
  if (!token || !bucket) return NextResponse.json({ ok: false }, { status: 403 });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > token.maxBytes) return NextResponse.json({ ok: false }, { status: 413 });
  // Never overwrite: each path is new (random id) and used once.
  if (await bucket.head(token.path)) return NextResponse.json({ ok: false }, { status: 409 });

  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > token.maxBytes)
    return NextResponse.json({ ok: false }, { status: 413 });

  const sha256 = await crypto.subtle.digest("SHA-256", body);
  await bucket.put(token.path, body, {
    httpMetadata: { contentType: token.mime || "application/octet-stream" },
    // R2 checks the bytes it stored match these.
    sha256,
  });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
