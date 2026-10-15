/**
 * The Supabase secret key for owner-run scripts. Uses SUPABASE_SECRET_KEY from
 * .env.local if filled, otherwise reads it from the linked project with the Supabase
 * CLI (`npx supabase login` + `npx supabase link` done once). Never printed.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

export function secretKey(): string {
  const fromEnv = process.env.SUPABASE_SECRET_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const ref = readFileSync("supabase/.temp/project-ref", "utf8").trim();
    if (!/^[a-z0-9]{20}$/.test(ref)) throw new Error("bad project ref");
    // --reveal: without it the CLI returns the secret key masked.
    const json = execSync(`npx supabase projects api-keys --project-ref ${ref} --reveal -o json`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const keys = JSON.parse(json) as { type?: string; api_key?: string }[];
    const key = keys.find((k) => k.type === "secret")?.api_key;
    if (key) return key;
  } catch {
    // fall through
  }
  console.error(
    "Could not get the secret key. Run `npx supabase login` and `npx supabase link` first,\n" +
      "or fill SUPABASE_SECRET_KEY in .env.local.",
  );
  process.exit(1);
}
