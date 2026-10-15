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
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { MIN_PASSWORD_LENGTH, setLoginPassword } from "../src/server/login-accounts.ts";
import { secretKey } from "./lib/secret-key.mts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url) {
  console.error("NEXT_PUBLIC_SUPABASE_URL is missing in .env.local.");
  process.exit(1);
}

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Question on its own line (the terminal redraws the typing line), typing hidden.
      process.stdout.write(`${question}\n> `);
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
  false, // the person (or owner) typed it themselves
);
if (!result.ok) {
  console.error(`Failed: ${result.error}`);
  process.exit(1);
}
console.log(`Done. ${employee.name} can now sign in with ${employee.email} and this password.`);
