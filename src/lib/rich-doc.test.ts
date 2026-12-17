import { describe, expect, it, vi } from "vitest";
import {
  docImageName,
  findTempImageIds,
  isValidDocLink,
  resolveDocImages,
  sanitizeDocHtml,
  sopGroupsToHtml,
  trainingSectionsToHtml,
} from "./rich-doc";

describe("sanitizeDocHtml (the one place a saved document's safety is decided)", () => {
  it("keeps the small set of tags/marks the editor itself can produce", () => {
    const html =
      "<h1>Title</h1><p><strong>bold</strong> <em>em</em> <u>u</u></p><ul><li>a</li></ul>";
    expect(sanitizeDocHtml(html)).toBe(html);
  });

  it("strips a script tag and its contents entirely", () => {
    expect(sanitizeDocHtml("<p>hi</p><script>alert(1)</script>")).toBe("<p>hi</p>");
  });

  it("unwraps any other disallowed tag, keeping only its plain text", () => {
    expect(sanitizeDocHtml("<blockquote>no</blockquote><p>yes</p>")).toBe("no<p>yes</p>");
  });

  it("strips an inline event handler and a javascript: link, even disguised as a plain tag", () => {
    expect(sanitizeDocHtml('<p onclick="alert(1)">hi</p>')).toBe("<p>hi</p>");
    expect(sanitizeDocHtml('<a href="javascript:alert(1)">bad</a>')).toBe(
      '<a target="_blank" rel="noopener noreferrer">bad</a>',
    );
  });

  it("forces target=_blank and rel=noopener noreferrer on a link", () => {
    expect(sanitizeDocHtml('<a href="https://example.com">x</a>')).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>',
    );
  });

  it("keeps a picture served by this app's own doc-images route", () => {
    const html = '<img src="/api/trainings/t1/doc-images/abc.jpg" alt="">';
    expect(sanitizeDocHtml(html)).toBe('<img src="/api/trainings/t1/doc-images/abc.jpg" alt="" />');
    expect(sanitizeDocHtml('<img src="/api/sops/s1/doc-images/abc.png" alt="">')).toContain(
      "/api/sops/s1/doc-images/abc.png",
    );
  });

  it("keeps a training's legacy per-box picture (the adapter's own seed content)", () => {
    const html = '<img src="/api/trainings/t1/steps/0/1?v=3" alt="">';
    expect(sanitizeDocHtml(html)).toBe('<img src="/api/trainings/t1/steps/0/1?v=3" alt="" />');
  });

  it("drops a picture pointed anywhere else — another site, or a data: URI", () => {
    expect(sanitizeDocHtml('<img src="https://evil.example/x.png">')).toBe("");
    expect(sanitizeDocHtml('<img src="data:image/png;base64,AAAA">')).toBe("");
  });

  it("drops a data-temp-id attribute (never an allowed img attribute)", () => {
    const html = '<img src="/api/trainings/t1/doc-images/a.jpg" data-temp-id="x" alt="">';
    expect(sanitizeDocHtml(html)).not.toContain("data-temp-id");
  });

  it("is empty in, empty out", () => {
    expect(sanitizeDocHtml("")).toBe("");
  });
});

describe("isValidDocLink", () => {
  it("accepts empty, http and https", () => {
    expect(isValidDocLink("")).toBe(true);
    expect(isValidDocLink("https://docs.google.com/x")).toBe(true);
    expect(isValidDocLink("http://example.com")).toBe(true);
  });
  it("refuses anything else", () => {
    expect(isValidDocLink("javascript:alert(1)")).toBe(false);
    expect(isValidDocLink("ftp://x")).toBe(false);
    expect(isValidDocLink("not a url")).toBe(false);
  });
});

describe("trainingSectionsToHtml / sopGroupsToHtml (legacy → new editor adapter)", () => {
  it("turns each box into a heading + paragraph, in order, escaping text", () => {
    const html = trainingSectionsToHtml(
      [[{ heading: "Step <1>", text: "Do this & that", image: null }]],
      () => "unused",
    );
    expect(html).toBe("<h2>Step &lt;1&gt;</h2><p>Do this &amp; that</p>");
  });

  it("adds an image tag, via the caller's own URL, only when the box had one", () => {
    const html = trainingSectionsToHtml(
      [[{ heading: "", text: "see below", image: "trainings/t1/steps/0/0" }]],
      (si, bi) => `/api/trainings/t1/steps/${si}/${bi}`,
    );
    expect(html).toBe('<p>see below</p><img src="/api/trainings/t1/steps/0/0" alt="">');
  });

  it("keeps line breaks inside one box as <br>", () => {
    const html = trainingSectionsToHtml([[{ heading: "", text: "a\nb", image: null }]], () => "x");
    expect(html).toBe("<p>a<br>b</p>");
  });

  it("sopGroupsToHtml has no pictures (SOPs never had any)", () => {
    expect(sopGroupsToHtml([[{ heading: "H", text: "t" }]])).toBe("<h2>H</h2><p>t</p>");
  });
});

describe("docImageName", () => {
  it("keeps a known picture extension, lower-cased", () => {
    expect(docImageName("Photo.PNG")).toMatch(/\.png$/);
    expect(docImageName("a.jpeg")).toMatch(/\.jpeg$/);
  });
  it("falls back to .jpg for anything else", () => {
    expect(docImageName("weird.exe")).toMatch(/\.jpg$/);
    expect(docImageName("no-extension")).toMatch(/\.jpg$/);
  });
  it("is always a fresh random name", () => {
    expect(docImageName("a.png")).not.toBe(docImageName("a.png"));
  });
});

describe("findTempImageIds", () => {
  it("finds every data-temp-id, in order, and nothing else", () => {
    const html =
      '<p>x</p><img data-temp-id="11111111-1111-1111-1111-111111111111" src="blob:a">' +
      '<img data-temp-id="22222222-2222-2222-2222-222222222222" src="blob:b">';
    expect(findTempImageIds(html)).toEqual([
      "11111111-1111-1111-1111-111111111111",
      "22222222-2222-2222-2222-222222222222",
    ]);
  });
  it("is empty when there is nothing pending", () => {
    expect(findTempImageIds("<p>no pictures here</p>")).toEqual([]);
  });
});

describe("resolveDocImages (uploads what's still local, then rewrites src)", () => {
  const tempId = "33333333-3333-3333-3333-333333333333";
  const file = new File(["x"], "a.jpg", { type: "image/jpeg" });

  it("uploads a pending picture and rewrites its src to the served address", async () => {
    const html = `<p>before</p><img data-temp-id="${tempId}" src="blob:fake">`;
    const prepare = vi
      .fn()
      .mockResolvedValue({ ok: true, path: "p", token: "t", name: "real.jpg" });
    const upload = vi.fn().mockResolvedValue(true);
    const result = await resolveDocImages(
      html,
      new Map([[tempId, file]]),
      prepare,
      upload,
      (name) => `/api/trainings/t1/doc-images/${name}`,
    );
    expect(result).toEqual({
      ok: true,
      html: `<p>before</p><img data-temp-id="${tempId}" src="/api/trainings/t1/doc-images/real.jpg">`,
    });
    expect(prepare).toHaveBeenCalledWith({ name: "a.jpg", size: 1, mime: "image/jpeg" });
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ path: "p", token: "t" }), file);
  });

  it("skips a temp id whose file is gone (the picture was removed before saving)", async () => {
    const html = `<img data-temp-id="${tempId}" src="blob:fake">`;
    const prepare = vi.fn();
    const result = await resolveDocImages(html, new Map(), prepare, vi.fn(), () => "x");
    expect(result).toEqual({ ok: true, html });
    expect(prepare).not.toHaveBeenCalled();
  });

  it("stops and reports the error when the server refuses the upload", async () => {
    const html = `<img data-temp-id="${tempId}" src="blob:fake">`;
    const prepare = vi.fn().mockResolvedValue({ ok: false, error: "notAllowed" });
    const result = await resolveDocImages(
      html,
      new Map([[tempId, file]]),
      prepare,
      vi.fn(),
      () => "x",
    );
    expect(result).toEqual({ ok: false, error: "notAllowed" });
  });

  it("refuses a file over the size limit without ever calling prepare", async () => {
    const big = new File([new Uint8Array(6 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });
    const html = `<img data-temp-id="${tempId}" src="blob:fake">`;
    const prepare = vi.fn();
    const result = await resolveDocImages(
      html,
      new Map([[tempId, big]]),
      prepare,
      vi.fn(),
      () => "x",
    );
    expect(result).toEqual({ ok: false, error: "fileTooBig" });
    expect(prepare).not.toHaveBeenCalled();
  });
});
