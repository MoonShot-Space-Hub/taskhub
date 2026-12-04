import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MIME_TYPES,
  attachmentCategory,
  attachmentMaxBytes,
  humanAttachmentSize,
  isAllowedAttachment,
} from "./attachments";

describe("attachmentCategory", () => {
  it("classifies every supported workplace file type", () => {
    expect(attachmentCategory("application/pdf")).toBe("document");
    expect(attachmentCategory("application/vnd.ms-excel")).toBe("document");
    expect(attachmentCategory("image/png")).toBe("image");
    expect(attachmentCategory("video/mp4")).toBe("video");
    expect(attachmentCategory("audio/mpeg")).toBe("audio");
    expect(attachmentCategory("application/zip")).toBe("archive");
  });

  it("returns null for a type outside the allowlist", () => {
    expect(attachmentCategory("application/x-msdownload")).toBeNull();
    expect(attachmentCategory("")).toBeNull();
  });
});

describe("isAllowedAttachment", () => {
  it("allows a recognised MIME type with a matching, safe extension", () => {
    expect(isAllowedAttachment("report.pdf", "application/pdf")).toBe(true);
    expect(isAllowedAttachment("photo.png", "image/png")).toBe(true);
  });

  it("blocks a dangerous extension even when the browser reports a safe MIME type", () => {
    // A renamed executable the OS misreports as something else entirely.
    expect(isAllowedAttachment("totally-a-pdf.exe", "application/pdf")).toBe(false);
    expect(isAllowedAttachment("setup.bat", "text/plain")).toBe(false);
    expect(isAllowedAttachment("payload.js", "text/plain")).toBe(false);
  });

  it("blocks a MIME type outside the allowlist regardless of extension", () => {
    expect(isAllowedAttachment("archive.iso", "application/x-iso9660-image")).toBe(false);
  });

  it("is case-insensitive about the extension", () => {
    expect(isAllowedAttachment("INSTALLER.EXE", "application/pdf")).toBe(false);
  });
});

describe("attachmentMaxBytes", () => {
  it("returns the right category's cap", () => {
    expect(attachmentMaxBytes("application/pdf")).toBe(ATTACHMENT_MAX_BYTES.document);
    expect(attachmentMaxBytes("image/jpeg")).toBe(ATTACHMENT_MAX_BYTES.image);
    expect(attachmentMaxBytes("video/mp4")).toBe(ATTACHMENT_MAX_BYTES.video);
    expect(attachmentMaxBytes("audio/wav")).toBe(ATTACHMENT_MAX_BYTES.audio);
    expect(attachmentMaxBytes("application/zip")).toBe(ATTACHMENT_MAX_BYTES.archive);
  });

  it("returns 0 for an unrecognised type (so size checks always fail safe)", () => {
    expect(attachmentMaxBytes("application/x-msdownload")).toBe(0);
  });
});

describe("humanAttachmentSize", () => {
  it("formats bytes, kilobytes and megabytes", () => {
    expect(humanAttachmentSize(500)).toBe("500 B");
    expect(humanAttachmentSize(2048)).toBe("2 KB");
    expect(humanAttachmentSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

describe("ATTACHMENT_MIME_TYPES", () => {
  it("has no duplicate entries and backs isAllowedAttachment for every listed type", () => {
    expect(new Set(ATTACHMENT_MIME_TYPES).size).toBe(ATTACHMENT_MIME_TYPES.length);
    for (const mime of ATTACHMENT_MIME_TYPES) {
      expect(isAllowedAttachment(`file.${mime.split("/")[1]}`, mime)).toBe(true);
    }
  });
});
