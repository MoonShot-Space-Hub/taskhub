import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "./zip";

describe("zip", () => {
  it("computes CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("builds a stored zip with both files", async () => {
    const enc = new TextEncoder();
    const blob = makeZip([
      { name: "transcript.txt", data: enc.encode("hello") },
      { name: "part-1.m4a", data: new Uint8Array([1, 2, 3]) },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    // local headers + names + data: (30+14+5) + (30+10+3) = 92; central dir starts there.
    expect(view.getUint32(end + 16, true)).toBe(92);
    expect(new TextDecoder().decode(bytes.slice(30, 44))).toBe("transcript.txt");
  });
});
