import { describe, expect, it } from "vitest";
import { cleanUrl, clockTime } from "./notes";

describe("cleanUrl (link buttons in Notes)", () => {
  it("keeps normal links", () => {
    expect(cleanUrl("https://docs.google.com/spreadsheets/d/abc/edit")).toBe(
      "https://docs.google.com/spreadsheets/d/abc/edit",
    );
    expect(cleanUrl("  http://example.com  ")).toBe("http://example.com/");
  });

  it("adds https:// when it is missing", () => {
    expect(cleanUrl("drive.google.com/drive/folders/xyz")).toBe(
      "https://drive.google.com/drive/folders/xyz",
    );
    expect(cleanUrl("site.com:8080/x")).toBe("https://site.com:8080/x");
  });

  it("refuses anything that is not a web link", () => {
    expect(cleanUrl("")).toBeNull();
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("mailto:a@b.com")).toBeNull();
    expect(cleanUrl("hello")).toBeNull();
  });
});

describe("clockTime", () => {
  it("shows minutes and hours", () => {
    expect(clockTime(65)).toBe("1:05");
    expect(clockTime(3729)).toBe("1:02:09");
  });
});
