// No "server-only" import: scripts/set-password.mts reuses this file. It is only ever
// called with a service-role client, which never reaches the browser.
import type { SupabaseClient } from "@supabase/supabase-js";

export const MIN_PASSWORD_LENGTH = 8;

/**
 * Creates or updates the sign-in account (email + password) for an employee and links
 * it. Admins hand the password to the person (owner's decision, 2026-10-15).
 * Needs a service-role client.
 */
export async function setLoginPassword(
  db: SupabaseClient,
  employee: { id: string; email: string; authUserId: string | null },
  password: string,
  /** True when an admin hands out the password: the person must pick their own at sign-in. */
  mustChange: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let userId = employee.authUserId;

  if (userId) {
    const { error } = await db.auth.admin.updateUserById(userId, {
      email: employee.email,
      password,
      email_confirm: true,
    });
    if (error) return { ok: false, error: error.message };
  } else {
    const created = await db.auth.admin.createUser({
      email: employee.email,
      password,
      email_confirm: true,
    });
    if (created.error) {
      // An account with this email may already exist (e.g. from an earlier sign-in try).
      const existing = await findUserIdByEmail(db, employee.email);
      if (!existing) return { ok: false, error: created.error.message };
      const { error } = await db.auth.admin.updateUserById(existing, {
        password,
        email_confirm: true,
      });
      if (error) return { ok: false, error: error.message };
      userId = existing;
    } else {
      userId = created.data.user.id;
    }
  }

  const { error } = await db
    .from("employees")
    .update({ auth_user_id: userId, must_change_password: mustChange })
    .eq("id", employee.id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

async function findUserIdByEmail(db: SupabaseClient, email: string): Promise<string | null> {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 100 });
    if (error) return null;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < 100) return null;
  }
  return null;
}
