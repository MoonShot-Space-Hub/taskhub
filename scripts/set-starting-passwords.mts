/**
 * npm run set-starting-passwords
 *
 * Gives everyone on the team list who has NO sign-in yet the same starting password,
 * and makes them choose their own password the first time they sign in.
 * Skips: people who already have a sign-in, switched-off people and the hidden system
 * account. The password is typed in hidden (or given in STARTING_PASSWORD) and never
 * stored anywhere except Supabase.
 */
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { MIN_PASSWORD_LENGTH, setLoginPassword } from "../src/server/login-accounts.ts";
import { secretKey } from "./lib/secret-key.mts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url) {
  console.error("NEXT_PUBLIC_SUPABASE_URL is missing in .env.local.");
  process.exit(1);
}

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(`${question}\n> `);
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {};
    rl.question("", (answer) => {
      process.stdout.write("\n");
      rl.close();
      resolve(answer);
    });
  });
}

const password =
  process.env.STARTING_PASSWORD ??
  (await askHidden(
    `Starting password for everyone (at least ${MIN_PASSWORD_LENGTH} characters, hidden):`,
  ));
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Too short. Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}

const db = createClient(url, secretKey(), { auth: { persistSession: false } });
const { data: people, error } = await db
  .from("employees")
  .select("id, name, email, auth_user_id")
  .eq("active", true)
  .eq("is_hidden", false)
  .is("auth_user_id", null)
  .order("name");
if (error) {
  console.error(`Could not read the team list: ${error.message}`);
  process.exit(1);
}

console.log(`${people.length} people get the starting password on ${new URL(url).host}.`);
let done = 0;
for (const p of people as { id: string; name: string; email: string; auth_user_id: null }[]) {
  const result = await setLoginPassword(
    db,
    { id: p.id, email: p.email, authUserId: p.auth_user_id },
    password,
    true, // must choose their own password at first sign-in
  );
  if (result.ok) done += 1;
  else console.error(`  ${p.name} <${p.email}>: FAILED: ${result.error}`);
}
console.log(`Done: ${done} of ${people.length} can now sign in and will be asked to change it.`);
process.exit(done === people.length ? 0 : 1);
