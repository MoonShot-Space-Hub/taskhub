import "server-only";
import { z } from "zod";
import { isSuperAdmin, isTopLevel } from "@/lib/permissions";
import type { CurrentEmployee } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { istToIso } from "@/lib/when";
import { notify, type Alert } from "./notify";

/** Meetings: anyone can invite anyone (like messages); the organiser changes or cancels. */

export type MeetingError =
  | "notAllowed"
  | "notFound"
  | "titleRequired"
  | "timeInvalid"
  | "linkInvalid"
  | "peopleRequired"
  | "departmentsRequired"
  | "generic";
export type MeetingResult = { ok: true; id?: string } | { ok: false; error: MeetingError };

const time = z.string().regex(/^\d{2}:\d{2}$/);
export const meetingInput = z.object({
  title: z.string().trim().min(1, "titleRequired").max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "timeInvalid"),
  start: time,
  minutes: z.number().int().min(15).max(480).default(30),
  place: z.string().trim().max(200).default(""),
  link: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "linkInvalid")
    .default(""),
  agenda: z.string().trim().max(5000).default(""),
  attendeeIds: z.array(z.uuid()).max(100).default([]),
  teamIds: z.array(z.uuid()).max(20).default([]),
  repeat: z.enum(["none", "weekly", "monthly"]).default("none"),
  /** "training" = a training for whole departments, made only by the Super Admin. */
  kind: z.enum(["meeting", "training"]).default("meeting"),
});

const MEETING_ERRORS: MeetingError[] = ["titleRequired", "timeInvalid", "linkInvalid"];

export async function createMeeting(
  actor: CurrentEmployee,
  raw: z.input<typeof meetingInput>,
): Promise<MeetingResult> {
  const parsed = meetingInput.safeParse(raw);
  if (!parsed.success) {
    const m = parsed.error.issues[0]?.message as MeetingError;
    return { ok: false, error: MEETING_ERRORS.includes(m) ? m : "generic" };
  }
  const input = parsed.data;
  const training = input.kind === "training";
  if (training && !isSuperAdmin(actor)) return { ok: false, error: "notAllowed" };
  if (training && input.teamIds.length === 0) return { ok: false, error: "departmentsRequired" };
  const startsAt = istToIso(input.date, input.start);
  if (new Date(startsAt).getTime() < Date.now() - 5 * 60_000) {
    return { ok: false, error: "timeInvalid" };
  }
  const endsAt = new Date(new Date(startsAt).getTime() + input.minutes * 60_000).toISOString();

  const db = createServiceClient(actor.id);
  // Whole teams → their active members (main or extra team).
  const ids = new Set(input.attendeeIds);
  if (input.teamIds.length) {
    const [{ data: main }, { data: extra }] = await Promise.all([
      db.from("employees").select("id").in("main_team_id", input.teamIds),
      db
        .from("employee_teams")
        .select("employee_id")
        .in("team_id", input.teamIds)
        .is("removed_at", null),
    ]);
    for (const r of main ?? []) ids.add(r.id as string);
    for (const r of extra ?? []) ids.add(r.employee_id as string);
  }
  ids.delete(actor.id);
  const { data: people } = ids.size
    ? await db
        .from("employees")
        .select("id")
        .in("id", [...ids])
        .eq("active", true)
        .eq("is_hidden", false)
    : { data: [] };
  const invited = (people ?? []).map((p) => p.id as string);
  if (invited.length === 0) return { ok: false, error: "peopleRequired" };

  const { data: meeting, error } = await db
    .from("meetings")
    .insert({
      title: input.title,
      starts_at: startsAt,
      ends_at: endsAt,
      place: input.place,
      link: input.link,
      agenda: input.agenda,
      repeat: input.repeat,
      created_by: actor.id,
      kind: input.kind,
      team_ids: training ? input.teamIds : [],
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !meeting) return fail("create meeting", error?.message);

  const { error: attendeesError } = await db
    .from("meeting_attendees")
    .insert([
      { meeting_id: meeting.id, employee_id: actor.id, response: "yes", responded_at: startsAt },
      ...invited.map((id) => ({ meeting_id: meeting.id, employee_id: id })),
    ]);
  if (attendeesError) return fail("invite people", attendeesError.message);

  await notify(
    db,
    actor.id,
    invited.map((to) => ({
      to,
      kind: training ? ("training_invite" as const) : ("meeting_invite" as const),
      link: `/meetings/${meeting.id}`,
      params: { from: actor.name, title: input.title, at: startsAt },
    })),
  );
  return { ok: true, id: meeting.id };
}

export const RESPONSES = ["yes", "no", "maybe"] as const;

export async function respondToMeeting(
  actor: CurrentEmployee,
  meetingId: string,
  response: string,
): Promise<MeetingResult> {
  if (!RESPONSES.includes(response as (typeof RESPONSES)[number])) {
    return { ok: false, error: "generic" };
  }
  if (!z.uuid().safeParse(meetingId).success) return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data } = await db
    .from("meeting_attendees")
    .update({ response, responded_at: new Date().toISOString() })
    .eq("meeting_id", meetingId)
    .eq("employee_id", actor.id)
    .is("removed_at", null)
    .select("meeting_id");
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

async function loadOwnMeeting(db: ReturnType<typeof createServiceClient>, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const { data } = await db
    .from("meetings")
    .select("id, title, starts_at, created_by, cancelled_at")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      title: string;
      starts_at: string;
      created_by: string;
      cancelled_at: string | null;
    }>();
  return data && !data.cancelled_at ? data : null;
}

/** Organiser (or an owner) cancels; everyone invited is told. */
export async function cancelMeeting(
  actor: CurrentEmployee,
  meetingId: string,
): Promise<MeetingResult> {
  const db = createServiceClient(actor.id);
  const meeting = await loadOwnMeeting(db, meetingId);
  if (!meeting) return { ok: false, error: "notFound" };
  if (meeting.created_by !== actor.id && !isTopLevel(actor)) {
    return { ok: false, error: "notAllowed" };
  }
  const { error } = await db
    .from("meetings")
    .update({ cancelled_at: new Date().toISOString(), repeat: "none" })
    .eq("id", meetingId);
  if (error) return fail("cancel meeting", error.message);

  const { data: attendees } = await db
    .from("meeting_attendees")
    .select("employee_id")
    .eq("meeting_id", meetingId)
    .is("removed_at", null);
  await notify(
    db,
    actor.id,
    (attendees ?? []).map((a): Alert => ({
      to: a.employee_id as string,
      kind: "meeting_cancelled",
      link: `/meetings/${meetingId}`,
      params: { from: actor.name, title: meeting.title, at: meeting.starts_at },
    })),
  );
  return { ok: true };
}

/** Training: the Super Admin marks who attended (null = not marked). */
export async function markAttendance(
  actor: CurrentEmployee,
  meetingId: string,
  employeeId: string,
  attended: boolean | null,
): Promise<MeetingResult> {
  if (!isSuperAdmin(actor)) return { ok: false, error: "notAllowed" };
  if (!z.uuid().safeParse(meetingId).success || !z.uuid().safeParse(employeeId).success)
    return { ok: false, error: "notFound" };
  const db = createServiceClient(actor.id);
  const { data: meeting } = await db
    .from("meetings")
    .select("kind")
    .eq("id", meetingId)
    .maybeSingle<{ kind: string }>();
  if (meeting?.kind !== "training") return { ok: false, error: "notFound" };
  const { data, error } = await db
    .from("meeting_attendees")
    .update({
      attended,
      attendance_marked_by: attended === null ? null : actor.id,
      attendance_marked_at: attended === null ? null : new Date().toISOString(),
    })
    .eq("meeting_id", meetingId)
    .eq("employee_id", employeeId)
    .is("removed_at", null)
    .select("employee_id");
  if (error) return fail("mark attendance", error.message);
  return data?.length ? { ok: true } : { ok: false, error: "notFound" };
}

/** Meeting notes: the organiser and anyone invited can write them. */
export async function saveMeetingNotes(
  actor: CurrentEmployee,
  meetingId: string,
  notes: string,
): Promise<MeetingResult> {
  const db = createServiceClient(actor.id);
  if (!z.uuid().safeParse(meetingId).success) return { ok: false, error: "notFound" };
  const { data: seen } = await db.rpc("can_see_meeting_for", {
    p_employee: actor.id,
    p_meeting: meetingId,
  });
  if (!seen) return { ok: false, error: "notFound" };
  const { error } = await db
    .from("meetings")
    .update({ notes: notes.slice(0, 20000) })
    .eq("id", meetingId);
  return error ? fail("save notes", error.message) : { ok: true };
}

// ---------------------------------------------------------------------------
// Reads (signed-in session, Row Level Security)
// ---------------------------------------------------------------------------

export type Meeting = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  place: string;
  link: string;
  agenda: string;
  notes: string;
  repeat: "none" | "weekly" | "monthly";
  createdBy: string;
  cancelled: boolean;
  kind: "meeting" | "training";
  /** Departments a training is for. */
  teamIds: string[];
  attendees: {
    employeeId: string;
    response: "pending" | "yes" | "no" | "maybe";
    /** Trainings: null = not marked yet. */
    attended: boolean | null;
  }[];
};

const MEETING_COLUMNS =
  "id, title, starts_at, ends_at, place, link, agenda, notes, repeat, created_by, cancelled_at, kind, team_ids, attendees:meeting_attendees(employee_id, response, removed_at, attended)";

type MeetingRow = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  place: string;
  link: string;
  agenda: string;
  notes: string;
  repeat: Meeting["repeat"];
  created_by: string;
  cancelled_at: string | null;
  kind: Meeting["kind"];
  team_ids: string[] | null;
  attendees: {
    employee_id: string;
    response: Meeting["attendees"][number]["response"];
    removed_at: string | null;
    attended: boolean | null;
  }[];
};

const toMeeting = (r: MeetingRow): Meeting => ({
  id: r.id,
  title: r.title,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  place: r.place,
  link: r.link,
  agenda: r.agenda,
  notes: r.notes,
  repeat: r.repeat,
  createdBy: r.created_by,
  cancelled: r.cancelled_at !== null,
  kind: r.kind ?? "meeting",
  teamIds: r.team_ids ?? [],
  attendees: r.attendees
    .filter((a) => !a.removed_at)
    .map((a) => ({ employeeId: a.employee_id, response: a.response, attended: a.attended })),
});

/** My meetings between two instants (not cancelled). */
export async function loadMeetings(fromIso: string, toIso: string): Promise<Meeting[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meetings")
    .select(MEETING_COLUMNS)
    .is("cancelled_at", null)
    .gte("ends_at", fromIso)
    .lt("starts_at", toIso)
    .order("starts_at");
  return ((data ?? []) as unknown as MeetingRow[]).map(toMeeting);
}

/** Trainings I was invited to (the Super Admin: the ones they made), newest first. */
export async function loadTrainings(): Promise<Meeting[]> {
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meetings")
    .select(MEETING_COLUMNS)
    .eq("kind", "training")
    .order("starts_at", { ascending: false })
    .limit(200);
  return ((data ?? []) as unknown as MeetingRow[]).map(toMeeting);
}

export async function loadMeeting(id: string): Promise<Meeting | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("meetings")
    .select(MEETING_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  return data ? toMeeting(data as unknown as MeetingRow) : null;
}

function fail(what: string, message?: string): { ok: false; error: MeetingError } {
  console.error(`Could not ${what}:`, message);
  return { ok: false, error: "generic" };
}
