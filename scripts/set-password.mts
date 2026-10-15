/**
 * npm run set-password
 *
 * Sets the sign-in password for someone who is already on the team list. Use it for
 * the very first admin (after that, admins set passwords in Admin → People).
 *
 * The secret key is taken from SUPABASE_SECRET_KEY in .env.local, or — if that is
 * empty — read directly from the linked Supabase project with the Supabase CLI
 * (`npx supabase login` + `npx supabase link` must have been done). It is never shown.
 * The password is typed in hidden and never stored anywhere except Supabase.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { MIN_PASSWORD_LENGTH, setLoginPassword } from "../src/server/login-accounts.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url) {
  console.error("NEXT_PUBLIC_SUPABASE_URL is missing in .env.local.");
  process.exit(1);
}

function secretKey(): string {
  const fromEnv = process.env.SUPABASE_SECRET_KEY?.trim();
  if (fromEnv) return fromEnv;
  try {
    const ref = readFileSync("supabase/.temp/project-ref", "utf8").trim();
    if (!/^[a-z0-9]{20}$/.test(ref)) throw new Error("bad project ref");
    // --reveal: without it the CLI returns the secret key masked. Never printed.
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

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Print the question, then hide what is typed.
      process.stdout.write(question);
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {};
      rl.question("", (answer) => {
        process.stdout.write("\n");
        rl.close();
        resolve(answer);
      });
    } else {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
    }
  });
}

const email = (process.argv[2] ?? (await ask("Email: "))).trim().toLowerCase();
const db = createClient(url, secretKey(), { auth: { persistSession: false } });

const { data: employee, error } = await db
  .from("employees")
  .select("id, name, email, auth_user_id, active")
  .eq("email", email)
  .maybeSingle<{
    id: string;
    name: string;
    email: string;
    auth_user_id: string | null;
    active: boolean;
  }>();
if (error) {
  console.error(`Could not read the team list: ${error.message}`);
  process.exit(1);
}
if (!employee || !employee.active) {
  console.error(`${email} is not an active person on the team list. Add them first.`);
  process.exit(1);
}

console.log(
  `Setting the password for ${employee.name} <${employee.email}> on ${new URL(url).host}`,
);
const password = await ask(
  `New password (at least ${MIN_PASSWORD_LENGTH} characters, hidden): `,
  true,
);
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Too short. Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}
const again = await ask("Type it again: ", true);
if (again !== password) {
  console.error("The two passwords are different. Nothing was changed.");
  process.exit(1);
}

const result = await setLoginPassword(
  db,
  { id: employee.id, email: employee.email, authUserId: employee.auth_user_id },
  password,
);
if (!result.ok) {
  console.error(`Failed: ${result.error}`);
  process.exit(1);
}
console.log(`Done. ${employee.name} can now sign in with ${employee.email} and this password.`);
