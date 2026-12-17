/** Zod-free, so the SOPs screen doesn't download the validation library. sops.ts re-exports it. */

/**
 * SOP visibility floor (owner, 2026-11-24): whoever can edit an SOP may narrow a
 * sensitive one further, on top of today's department rule. Null = no floor (today's
 * behaviour). Enforced in the database (the "Read SOPs" RLS policy); whoever may edit
 * the SOP always reads it too, even below the floor.
 */
export const SOP_VISIBILITY_FLOORS = ["HOD", "MANAGER", "ADMIN"] as const;
export type SopVisibilityFloor = (typeof SOP_VISIBILITY_FLOORS)[number];
