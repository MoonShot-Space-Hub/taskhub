import { describe, expect, it } from "vitest";
import { fileTypeLabel, isAllowedMime } from "./chat-files";

describe("chat files", () => {
  it("allows any file type", () => {
    for (const mime of [
      "application/zip",
      "video/mp4",
      "text/csv",
      "application/octet-stream",
      "",
    ]) {
      expect(isAllowedMime(mime)).toBe(true);
    }
  });

  it("labels a file by its ending", () => {
    expect(fileTypeLabel("Report.xlsx", "application/vnd.ms-excel")).toBe("XLSX");
    expect(fileTypeLabel("clip.mp4", "video/mp4")).toBe("MP4");
    expect(fileTypeLabel("scan", "application/pdf")).toBe("PDF");
    expect(fileTypeLabel("README", "application/octet-stream")).toBe("File");
  });
});
