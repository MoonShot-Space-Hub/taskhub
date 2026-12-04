import { describe, expect, test, vi } from "vitest";

const rpcResult = {
  data: [] as string[],
  error: null as { code?: string; message: string } | null,
};
const removed: Record<string, string[]> = {};

vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({
    rpc: async () => rpcResult,
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removed[bucket] = paths;
          return { error: null };
        },
      }),
    },
  }),
}));

const { purge } = await import("./purge");

const superAdmin = {
  id: "emp-1",
  accessLevel: "SUPER_ADMIN" as const,
  active: true,
  teamIds: [],
  leadTeamIds: [],
};

describe("purge (storage bucket routing for returned file paths)", () => {
  test("routes a new-style SOP/Training attachment path to the dedicated attachments bucket", async () => {
    rpcResult.data = ["sops/abc/files/photo.png", "trainings/xyz/files/notes.pdf"];
    rpcResult.error = null;
    for (const key of Object.keys(removed)) delete removed[key];

    const id = "11111111-1111-4111-8111-111111111111";
    const result = await purge(superAdmin as never, "sop", id, null);

    expect(result).toEqual({ ok: true });
    expect(removed["training-sop-files"]).toEqual([
      "sops/abc/files/photo.png",
      "trainings/xyz/files/notes.pdf",
    ]);
    expect(removed["chat-files"]).toBeUndefined();
  });

  test("still routes legacy paths (SOP PDF, training step pictures) to the shared chat-files bucket", async () => {
    rpcResult.data = ["sops/abc/old-pdf.pdf", "trainings/xyz/steps/0/1"];
    rpcResult.error = null;
    for (const key of Object.keys(removed)) delete removed[key];

    const id = "22222222-2222-4222-8222-222222222222";
    const result = await purge(superAdmin as never, "training", id, null);

    expect(result).toEqual({ ok: true });
    expect(removed["chat-files"]).toEqual(["sops/abc/old-pdf.pdf", "trainings/xyz/steps/0/1"]);
    expect(removed["training-sop-files"]).toBeUndefined();
  });

  test("splits a mix of legacy and new-style paths across both buckets", async () => {
    rpcResult.data = ["sops/abc/old-pdf.pdf", "sops/abc/files/new-file.docx"];
    rpcResult.error = null;
    for (const key of Object.keys(removed)) delete removed[key];

    const id = "33333333-3333-4333-8333-333333333333";
    const result = await purge(superAdmin as never, "sop", id, null);

    expect(result).toEqual({ ok: true });
    expect(removed["chat-files"]).toEqual(["sops/abc/old-pdf.pdf"]);
    expect(removed["training-sop-files"]).toEqual(["sops/abc/files/new-file.docx"]);
  });
});
