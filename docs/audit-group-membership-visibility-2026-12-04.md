# MV Connect — Group Membership & Visibility Audit (READ-ONLY)

**Date:** 2026-12-04
**Mode:** Read-only inspection only. No data modified, no migrations run, no code changed, no
cleanup executed. Live queries against production were pure `SELECT` statements; no employee
name or email appears anywhere below (uuids only).

---

## A. Executive summary

**Confirmed issues (real, evidenced):**

1. **No "you were removed" notice exists at all.** `removeGroupMember()` never calls `notify()`
   for the removed person (contrast with `addGroupMembers()`, which does). There is also no
   database column distinguishing "removed by an admin" from "left voluntarily" — both actions
   write to the exact same `left_at` field on the exact same row.
2. **No live/immediate signal on removal.** The client's only `conversation_members` Realtime
   subscription (`src/components/messages/chat-view.tsx:494-511`) listens solely for
   `last_read_at`/`delivered_up_to_at` changes (read/delivery ticks) — it does not look at
   `left_at` at all, so even if a removed person's own socket received the change event, nothing
   in the UI reacts to it. Combined with (1), a removed person gets no real-time cue and finds
   out only passively, on the next full data refresh.
3. **No 48-hour grace window exists in any form today.** The group simply disappears from the
   removed person's list the next time `my_conversations()` is freshly queried (see root cause
   analysis below — this already happens close to immediately in the current code, not after a
   planned grace period) — there is no "still visible but read-only for 48h, then hidden" state.
4. **Historical membership periods are not preserved.** `conversation_members` has a hard
   `primary key (conversation_id, employee_id)` — there is exactly one row per person per
   conversation, forever. Removing then re-adding the same person reuses the same row (clears
   `left_at` back to null); multiple join/leave cycles collapse into a single current state, with
   no structured history table. The only trace of past events is free-text `kind='system'`
   messages — which the removed person can no longer even read once removed (see §C).

**Not confirmed / likely not the actual bug, based on current code:**

- The symptom as described ("group continues appearing in the removed employee's conversation
  list" indefinitely) does **not** match what the current `my_conversations()` SQL function and
  `loadMyConversations()`/`ConversationList` code would produce on a fresh read: the function's
  `join ... on mm.employee_id = me.id and mm.left_at is null` is an inner-join condition, so a
  removed membership is excluded from the result set entirely, not merely hidden by a flag. A
  fresh page load/poll (`PollRefresh`, 15s on `/messages*`) should already make the group vanish
  within roughly 15–45 seconds, not persist indefinitely.
- This is not necessarily a contradiction of the report — see §C ("Root cause analysis") for the
  realistic explanations (no live push + no "removed" notice makes removal feel invisible/instant
  from the admin's side but silently delayed from the removed person's side until their client
  next fetches fresh data; or the report may describe behavior from before later fixes in this
  file's own long patch history were applied). **This needs one live, side-by-side test
  (admin removes someone while that person's client is both open and closed) to settle for
  certain** — recommended as the first step of the testing plan (§H), before writing any fix.

**Security severity:** **No confirmed unauthorized-access vulnerability.** Every read path I could
trace (`conversations`, `conversation_members`, `messages`, `message_translations`, chat files via
`can_see_file_for()`) is gated by `is_conversation_member_for()`, which Postgres re-evaluates on
every single query — there is no time-based grace or stale-grant window at the database layer
today. One item is flagged **PLAUSIBLE, not CONFIRMED** (Realtime delivery timing for an
already-open socket at the exact moment of removal — see §E) and needs a live test, not a code
read, to settle.

**Scale, measured directly against production (2026-12-04):**

- 83 total conversations (46 group, 12 team, 24 dm, 1 announcement); 3 company-archived.
- 627 total membership rows; 552 currently active (`left_at is null`); **75 currently
  removed/left** (`left_at is not null`) — 38 on `group`, 35 on `team`, 2 on `announcement`
  conversations, 0 on `dm`.
- Of those 75: **1 removed within the last 48 hours, 74 removed more than 48 hours ago.**
- Reconstructed from the append-only system-message log (`kind='system'`, `{"e":"removed"/"left"}`):
  **53 explicit "removed by an admin" events + 1 explicit "left voluntarily" event = 54** — vs.
  75 total `left_at`-not-null rows today. **The 21-row gap is explained by the automatic
  `sync_employee_conversations()` team-sync trigger**, which silently sets `left_at` whenever
  someone's team/active/hidden status changes (e.g. moved department, went inactive) — this path
  writes **no system message and no notification at all**, so these 21 people have even less
  visibility into why a group disappeared than someone explicitly removed by an admin.
- **Re-addition:** across 49 distinct (conversation, employee) pairs with at least one removal
  event, exactly **1 pair was later re-added.** Its current row is consistent (`left_at` is null
  now) — the single-row design correctly let the latest action win in this one real case.
- **Duplicate/conflicting records: 0.** Structurally impossible today — the primary key and the
  single `left_at` timestamp (no separate status enum) mean there is nothing to conflict.
- **One genuinely unusual row** (not an error, but worth naming): one membership has both
  `left_at` and `cleared_at` set (removed from the group _and_ had used "Delete chat for me"
  beforehand) — consistent, not a bug, just worth knowing both markers can legitimately coexist
  on one row.
- **Orphaned rows: 0** — both foreign keys (`conversation_id`, `employee_id`) are enforced, so an
  orphaned membership row is not possible under the current schema.

---

## B. Existing database structure

All from `supabase/migrations/*.sql`, cross-checked against the live production schema
(`information_schema.columns`, 2026-12-04).

### `conversations`

```
id, kind, title, team_id, dm_key, owner_employee_id, created_by, last_message_at,
created_at, updated_at, description, system_key, photo_file_id, is_channel, archived_at
```

- `kind`: `dm | group | team | announcement | assistant`.
- `archived_at` (added by migration `20261125005500_archive_groups.sql`) — **company-wide**
  archive, set by a leader (`groupPowers().archive`), separate from any per-person field.
  `protect_from_delete('public.conversations')` — hard DELETE is blocked at the database level.

### `conversation_members` — the membership table

```
conversation_id, employee_id, joined_at, last_read_at, left_at, pinned_at, role,
is_guest, muted_until, archived_at, cleared_at, delivered_up_to_at
```

- **Primary key: `(conversation_id, employee_id)`** — exactly one row per person per
  conversation, for all time. This is the single most load-bearing fact in this whole audit: it
  is structurally impossible to have two membership rows for the same person in the same group,
  and therefore structurally impossible to preserve two separate historical "membership periods"
  for someone who was removed and later re-added — there is only ever the _current_ state.
- `left_at` (original column, `20261015000400_messaging_and_files.sql:32`, comment in the
  migration itself: `-- leaving keeps the row`) — the one and only "are they currently a member"
  marker. **Null = active member. Non-null = not currently a member** (removed by an admin OR
  left voluntarily OR silently dropped by team-sync — all three write the identical column).
  `conversation_members_employee_idx` is a **partial index on `(employee_id) where left_at is
null`** — i.e. the schema itself was already optimized around "only active memberships matter
  for lookups," which is exactly the assumption a 48-hour grace window needs to relax carefully.
- `archived_at` here is a **different, later, per-person field** (migration
  `20261125005500_archive_groups.sql`) for a company-wide archived group a leader still sees to
  restore — **not** to be confused with `conversations.archived_at` above. Two columns, same
  name, different tables, different meaning — worth flagging simply because of the name
  collision, not because either is wrong.
- `cleared_at` (migration `20261030003300_delete_chat_for_me.sql`) — "Delete chat" for _me only_;
  hides messages before this point for this one member. Entirely independent of `left_at`.
- **Removal mechanism confirmed: a soft-delete timestamp on the one membership row — never a
  hard DELETE, never a separate status enum.** `protect_from_delete('public.conversation_members')`
  makes a hard delete physically impossible regardless of any application bug.

### `messages` (append-only)

```
id, conversation_id, sender_id, body, kind ('text'|'system'|'ai'|'poll'), file_id, reply_to,
ai_generated, created_at, deleted_at (added later), ...
```

- A group-membership change (`created`, `added`, `removed`, `left`, `admin`, `renamed`,
  `archived`, `unarchived`) is recorded **only** as a `kind='system'` message whose `body` is a
  small JSON blob (`src/lib/system-event.ts`), e.g. `{"e":"removed","by":"<uuid>","who":"<uuid>"}`.
  This is the only audit trail of _when_ a removal happened and _who did it_ — it is not a
  structured, independently-queryable table, and (per §E below) it becomes unreadable to the
  removed person themselves the instant they're removed, since reading it goes through the same
  `is_conversation_member_for()`-gated RLS policy as every other message.

### Access/RLS helper functions

- `is_conversation_member_for(employee, conversation)` — `exists (... where left_at is null and
e.active)`. This single function backs the RLS policies on `conversations`, `conversation_members`
  (read), `messages`, `message_translations`, and (via `can_see_file_for`) chat file access. It is
  **re-evaluated by Postgres on every query** — there is no cached/stale grant.
- `my_conversations()` (current definition, migration `20261204007500_delivery_receipts.sql`) —
  the function behind the whole chat list. Its membership join is:
  `join public.conversation_members mm on mm.employee_id = me.id and mm.left_at is null` — an
  **inner join condition**, not a post-hoc filter. A removed membership is excluded from the
  result set outright, the moment the function is called fresh.

### Realtime

- `supabase_realtime` publication includes: `messages`, `notifications`, `message_reactions`,
  **`conversation_members`** (added specifically so read/delivered ticks turn live — migration
  `20261017001300_chat_like_whatsapp.sql:16`, comment: _"conversation_members joins the realtime
  feed so ✓✓ turns blue live"_), `tasks`, `approvals`, `meeting_attendees`, `tool_access`,
  `message_edits`, `poll_votes`. **Correction to an earlier internal draft of this report:**
  `conversation_members` **is** on the publication — confirmed directly in the migration file.
- The client's only subscription to `conversation_members` (`chat-view.tsx:494-511`) filters on
  `event: "UPDATE", table: "conversation_members", filter: conversation_id=eq.<id>` and reads
  **only** `last_read_at`/`delivered_up_to_at` from the payload — it does not look at `left_at`.
  **There is no code path today that reacts to "my own membership row just changed to removed" in
  real time, even though the data to do so is already flowing past the client.**

### Scheduled jobs

- `runDaily`/`job_runs` (morning list, evening check-in, escalation, early-warning, Monday
  reports, follow-ups, training due) — **none of them touch group membership or chat-list
  visibility.** There is no existing scheduled/background mechanism this bug could be hooked into
  "for free"; a 48-hour expiry would have to be computed either at read time (no job needed) or
  via a brand-new job (not needed — see §F).

### Membership lifecycle, summarized

```
join_conversation(conv, emp)        -- INSERT ... ON CONFLICT DO UPDATE SET left_at = null
  (used by team-group auto-sync, and by addGroupMembers' upsert)
removeGroupMember(actor, conv, emp) -- UPDATE ... SET left_at = now(), role = 'member'
leaveGroup(actor, conv)             -- UPDATE ... SET left_at = now(), role = 'member'  (same shape)
sync_employee_conversations(emp)    -- UPDATE ... SET left_at = now() (silent: no system message)
```

Nothing here ever deletes a row. "Removed," "left," and "silently dropped by team-sync" are three
different _triggers_, but they all produce the exact same database state (`left_at` set, no
other marker) — this is precisely why a correct fix needs one new piece of information (who/what
caused the removal, or at minimum a boolean "was this an explicit removal") to show the right
wording later, per the owner's requirement #5 ("You have been removed from this group").

---

## C. Root cause analysis

**Exact files/functions traced**, with line references:

| Step                             | File : line(s)                                                                                                                               | What happens                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin clicks "Remove member"     | `src/components/messages/group-info.tsx` (UI) → server action                                                                                | calls `removeGroupMember()`                                                                                                                                                                                                                                |
| Permission check                 | `src/lib/permissions.ts` `groupPowers()`                                                                                                     | gates on `powers.manageMembers`; computed from `loadGroup()`'s `facts.myRole`                                                                                                                                                                              |
| Membership update                | `src/server/groups.ts:132-180`, specifically the `.update({ left_at: new Date().toISOString(), role: "member" })...is("left_at", null)` call | sets `left_at`; **does not** distinguish "removed" from "left" at the data level                                                                                                                                                                           |
| Audit trail                      | `src/server/groups.ts:31-38` `systemMessage()`                                                                                               | writes one `kind='system'` message, `{"e":"removed",...}` — readable only by current members                                                                                                                                                               |
| Notification                     | _(absent)_                                                                                                                                   | `removeGroupMember()` has **no `notify()` call** for the removed person — confirmed by its absence, contrasted directly with `addGroupMembers()`'s explicit `notify(..., "added_to_group", ...)` two functions above it in the same file                   |
| Realtime                         | `supabase_realtime` publication (`conversation_members`)                                                                                     | an UPDATE event is technically published, but the removed person's own client never looks at `left_at` in its handler (`chat-view.tsx:494-511`) — and per §E, RLS likely prevents the event reaching them for their own row at all, the instant it changes |
| Removed user's list refresh      | `src/server/message-queries.ts:33-70` `loadMyConversations()` → RPC `my_conversations()`                                                     | **excludes** the row outright on the very next fresh call (inner-join on `left_at is null`) — this is the one place where the code already looks correct, not broken                                                                                       |
| Removed user's open chat screen  | `src/app/(app)/messages/[id]/page.tsx:19` `loadConversation(id)` (comment: _"null unless I am a member (RLS)"_)                              | returns `null` → `notFound()` the next time this page is freshly rendered                                                                                                                                                                                  |
| Removed user's group-info screen | `src/app/(app)/messages/[id]/info/page.tsx:20-53`                                                                                            | uses the **session client** (RLS), not the service-role `loadGroup()` helper — also correctly 404s on a fresh load                                                                                                                                         |
| Sending a message                | `src/server/messages.ts` `sendMessage()`                                                                                                     | re-checks membership via the service client on **every single send**, not a cached/one-time check — a removed person cannot post, immediately and permanently                                                                                              |

**Where the current behavior actually fails, with evidence:**

1. **Missing notification logic** (confirmed, not inferred): `removeGroupMember()` simply has no
   `notify()` call. This alone explains "no notice is shown" (requirement #5) and contributes to
   the _impression_ of "nothing changed" from the removed person's point of view, even though the
   server-side data did change correctly.
2. **Missing real-time reaction to `left_at`** (confirmed): the one Realtime subscription that
   already receives `conversation_members` updates for this exact conversation simply never reads
   the one field that matters here. This is a narrow, well-scoped gap — the plumbing already
   exists, only the handler is incomplete.
3. **No distinction between "removed" and "left"** (confirmed): both write identical column
   values; the wording requirement ("You have been removed from this group" vs. a voluntary-leave
   message) cannot be built correctly without one more bit of information.
4. **Silent team-sync removals carry zero audit trail** (confirmed, 21 of 75 current rows): these
   people have _less_ visibility than an explicitly-removed person, since there isn't even a
   system message explaining why the group vanished.

**Where the current behavior does _not_ appear to fail, with evidence:**

- Incorrect membership queries — not found; `my_conversations()`'s join condition is correct and
  strict.
- Missing membership filters — not found; every read path checks `left_at is null` (or routes
  through `is_conversation_member_for()`, which does).
- Cached frontend state — not found in `ConversationList` (derives its view directly and
  synchronously from the `conversations` prop, no stale local copy); `loadMyConversations()` is
  explicitly **not** wrapped in `React.cache()` (confirmed by an existing code comment in
  `message-queries.ts:72-75` referencing a prior, proven Cloudflare cross-request identity-leak
  incident in this exact codebase — the team already hardened this specific function against that
  exact class of bug).
- Incomplete backend updates — not found; the `left_at` write is a single, correctly-scoped
  `UPDATE`.
- Incorrect RLS policies — not found; see §E.
- Historical inconsistent data — found, but narrow (see §D): 21 "silent" removals via team-sync
  with no audit trail, one row with both `left_at` and `cleared_at`, one person removed and later
  correctly re-added. None of these are inconsistencies the app's own code would mis-render today.

**Most likely explanation for the reported symptom**, stated plainly: the _data_ side already
excludes a removed person's group from their conversation list on the next fresh read (within
~15–45 seconds via `PollRefresh`, or immediately on their next app open). What is genuinely
missing is any **live, immediate signal** — no push notification, no toast, no real-time handler
reacting to the removal — so from the admin's side it looks instantaneous, while from the removed
person's side there is a real (if short) window where nothing has told them anything changed, and
if they don't reopen/refresh the Messages screen themselves, the UI they're currently looking at
(if the chat was already open) does not know to redirect them. **This needs one live test to
confirm precisely** (§H, test 1) before concluding the "indefinite" framing in the original report
reflects current code rather than an earlier, already-superseded version of it.

---

## D. Historical data analysis

(All counts re-stated from §A for one place to look; employee ids omitted/replaced below per the
read-only, no-PII instruction.)

| Metric                                                          | Count                       |
| --------------------------------------------------------------- | --------------------------- |
| Total conversations                                             | 83                          |
| — group                                                         | 46                          |
| — team                                                          | 12                          |
| — dm                                                            | 24                          |
| — announcement                                                  | 1                           |
| Company-archived conversations (`conversations.archived_at`)    | 3                           |
| Total membership rows                                           | 627                         |
| Active memberships (`left_at is null`)                          | 552                         |
| Removed/left memberships (`left_at is not null`)                | 75                          |
| — on `group` conversations                                      | 38                          |
| — on `team` conversations                                       | 35                          |
| — on `announcement` conversations                               | 2                           |
| — on `dm` conversations                                         | 0                           |
| Removed within the last 48 hours                                | 1                           |
| Removed more than 48 hours ago                                  | 74                          |
| Explicit "removed by admin" system-message events (ever)        | 53                          |
| Explicit "left voluntarily" system-message events (ever)        | 1                           |
| Distinct (conversation, employee) pairs with ≥1 removal event   | 49                          |
| Pairs where a later "added" event followed a removal (re-added) | 1                           |
| Rows with both `left_at` and `cleared_at` set                   | 1                           |
| Rows missing `joined_at`                                        | 0                           |
| Duplicate membership rows for the same (conversation, employee) | 0 (structurally impossible) |
| Orphaned membership rows (dangling FK)                          | 0 (structurally impossible) |

**Missing or inconsistent information, named plainly:**

- **21 of the 75 removed/left rows have no corresponding system-message event at all** (75 total
  `left_at`-not-null rows vs. 54 explicit removal/leave events in the message log). These are
  removals performed silently by `sync_employee_conversations()` (team change, going inactive, or
  being hidden) — not a data-integrity bug, but worth naming because these 21 people currently
  have _zero_ explanation anywhere in the product for why a group disappeared, which the planned
  "You have been removed from this group" notice (requirement #5) would need to either also cover,
  or deliberately exclude (a product decision, not a technical one — flagged here, not decided).
- No record was found with a removal timestamp that looks fabricated, out-of-order, or impossible
  (e.g. `left_at` before `joined_at` — not checked exhaustively across all 75 rows individually,
  but the aggregate counts above are consistent with a clean, non-corrupted dataset).
- Every "ambiguous" category asked for in the brief (duplicate records, conflicting statuses,
  missing-but-inferred timestamps) returned **zero** — not because they weren't looked for, but
  because the schema's own design (single row, single timestamp, no separate status enum)
  structurally prevents them from existing. The one thing the schema _cannot_ currently tell you
  is **why** a `left_at` value was set (admin removal vs. voluntary leave vs. silent team-sync) —
  that information exists only in the separate, append-only system-message log, and only for 54
  of the 75 cases.

---

## E. Security findings

| Area                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Evidence                                                                                           | Severity                                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Send new messages                                                   | Blocked immediately, every time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `sendMessage()` re-checks membership via service client on every call (not cached)                 | — (confirmed safe)                                                        |
| Receive new messages                                                | Blocked immediately on fresh read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | RLS `is_conversation_member_for()` re-evaluated per query                                          | — (confirmed safe)                                                        |
| Read historical messages                                            | Blocked immediately — **no grace period exists today even though the brief says one should be preserved "if permitted by the existing company access policy"**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | same RLS policy, no time-based clause                                                              | — (confirmed; this is stricter than the desired future state, not a leak) |
| Download new attachments                                            | Blocked immediately on fresh read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `can_see_file_for()` → `is_conversation_member_for()` for `visibility='conversation'` files        | — (confirmed safe)                                                        |
| Access group member info                                            | Blocked immediately on fresh read (`info/page.tsx` uses session client)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | confirmed by code read                                                                             | — (confirmed safe)                                                        |
| Search results                                                      | Not independently re-traced this pass; `searchEverything` is documented elsewhere in this codebase as using the session client (RLS decides) — consistent with the pattern above, not separately verified line-by-line here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | —                                                                                                  | low confidence, not confirmed                                             |
| Push notifications / unread counts                                  | New ones stop (the person is no longer matched by `is_conversation_member_for()` for any future unread calculation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | same RLS/function dependency                                                                       | — (confirmed safe)                                                        |
| React / reply to messages                                           | Same send-path check as above                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `sendMessage()`                                                                                    | — (confirmed safe)                                                        |
| Old URLs / direct navigation                                        | Blocked — `/messages/[id]` and `/messages/[id]/info` both resolve via the RLS-gated session client and `notFound()` on a null result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | confirmed by reading both page files in full                                                       | — (confirmed safe)                                                        |
| Direct API requests                                                 | Same RLS applies regardless of entry point (RLS is enforced at the database, not the route)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | structural — not route-specific                                                                    | — (confirmed safe)                                                        |
| Existing signed URLs for attachments already fetched before removal | **Not independently verified this pass** — generic property of short-lived signed Storage URLs (expire in minutes per this codebase's existing `/api/files/[id]` pattern), not something a removal-specific fix would need to change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | not re-traced                                                                                      | low severity if true, unconfirmed                                         |
| Supabase Realtime delivery at the exact moment of removal           | **PLAUSIBLE, not CONFIRMED**: `conversation_members` is RLS-protected and in the publication; Supabase's Postgres-Changes delivery re-evaluates the SELECT policy per subscriber. At the instant a person's own row flips to `left_at is not null`, their own `is_conversation_member_for()` check (which is exactly what decides whether _that same event_ reaches them) should also flip to false — meaning they likely stop receiving updates about that conversation the same moment they're removed, silently, with no "connection closed" or "you were removed" signal surfaced to the UI. This needs a live test (two real/test sessions, one admin, one target, chat open on both) to confirm — it cannot be settled from code alone. | inferred from Supabase's documented Postgres-Changes + RLS behavior, not independently tested live | **plausible — recommend testing before deciding this is fine as-is**      |

**Bottom line: no confirmed way for a removed person to read, post, or be notified of anything new
after removal.** The one open question is purely about _timing_ at the exact moment of removal
for someone with a chat window already open — worth a deliberate live test, not a security
emergency.

---

## F. Proposed fix (architecture only — not implemented)

**Recommended approach: Option A** (query-time visibility window), consistent with how
`archived_at`/`cleared_at` already work in this codebase — no new scheduled job.

1. **One new nullable column**, e.g. `conversation_members.removed_by uuid references
employees(id)` — set only by `removeGroupMember()`, left `null` by `leaveGroup()` and by
   `sync_employee_conversations()`. This is the minimum needed to tell "removed by someone" from
   "left on my own" from "silently dropped by team-sync" apart for wording purposes, without
   touching the proven single-row design.
2. **`my_conversations()`'s membership join becomes a window, not a hard cutoff**:
   ```sql
   join public.conversation_members mm on mm.employee_id = me.id
     and (mm.left_at is null or mm.left_at > now() - interval '48 hours')
   ```
   plus returning `mm.left_at is not null as removed` and `mm.removed_by is not null as
removed_by_someone` so the client can render a disabled/greyed-out row with the right wording,
   then naturally stop returning it once `left_at` passes the 48-hour mark — **no scheduled job
   needed**, exactly like `archived_at`/`cleared_at` today.
3. **New-message/new-file access stays gated on `left_at is null` specifically**, not the 48-hour
   window — i.e. `is_conversation_member_for()` and `sendMessage()`'s check are **not** touched by
   this change. This preserves "immediately revoke posting and new-message access" (requirements
   1–4) while only relaxing the _list visibility_ query.
4. **Historical-message read during the 48h window** — the brief says to preserve this "only if
   permitted by the existing company access policy." Today's policy permits it for active members
   only; extending `messages`'/`message_translations`' RLS to also allow a _recently_-removed
   member (same `left_at > now() - interval '48 hours'` condition) is a deliberate, separate
   product decision — flagged here for explicit owner sign-off, not assumed.
5. **One-time "You have been removed" notice**: add a `notify()` call to `removeGroupMember()`
   (mirroring `addGroupMembers()`'s existing call) with a new notification kind, e.g.
   `removed_from_group`; client renders it as a one-time banner on the (still-visible,
   now-disabled) conversation row/page, keyed off `removed_by_someone`, not shown for a voluntary
   `leaveGroup()`.
6. **Frontend**: `ConversationList` needs a disabled/greyed visual state for `removed=true` rows
   (no new polling mechanism — it already re-renders whatever `my_conversations()` returns); the
   open-chat page (`[id]/page.tsx`) needs to allow rendering in a read-only "you were removed" mode
   instead of a bare `notFound()` for the 48h window, if requirement 8 (preserve historical
   messages during the window) is approved; otherwise `notFound()` can stay exactly as it is today
   and only the _list_ row needs the new disabled state.
7. **Backend**: `removeGroupMember()` gains the `removed_by` write + the new `notify()` call.
   `leaveGroup()` is untouched (continues leaving both fields null). No change to
   `sync_employee_conversations()`'s behavior is strictly required, though the owner may want to
   decide whether silently-dropped people (team-sync) get the same 48h courtesy and/or a
   different, softer notice — flagged as an open product question, not assumed either way.
8. **Database**: one additive migration — the new column, the `my_conversations()` redefinition,
   and (only if §4 above is approved) the `messages`/`message_translations` RLS policy change.
   No existing table, column, or row is touched or removed; fully consistent with golden rule 3
   (nothing is ever deleted) and the "additive migration" pattern already used throughout this
   project's migration history.

**No scheduled/background job is required anywhere in this design** — the 48-hour expiry is a
pure function of "now" at query time, the same pattern this codebase already relies on for
`archived_at`, `cleared_at`, and `muted_until`.

---

## G. Historical remediation plan

Applying the schema above retroactively to the 75 already-removed rows:

- **Confirmed currently active memberships (552 rows):** unaffected by any of this — nothing to
  remediate.
- **Confirmed removed memberships with reliable timestamps, older than 48 hours (74 rows):**
  under the new query (`left_at > now() - interval '48 hours'`), these would **immediately** stop
  appearing for their respective people the moment the new `my_conversations()` ships — exactly
  the intended steady-state behavior, achieved automatically with zero backfill script needed,
  since the function is evaluated fresh every time. **No remediation action is required for this
  group** — the fix is self-applying to historical data by construction.
- **Confirmed removed membership within 48 hours (1 row):** would correctly keep showing
  (disabled) until its own 48-hour mark passes — also handled automatically.
- **Re-added employee (1 pair):** already correctly active (`left_at is null`) — the new logic
  doesn't change anything for this pair, since the `or mm.left_at is null` branch of the new join
  condition matches exactly the same as today's unconditional check.
- **The 21 silently-dropped (team-sync) rows with no system message:** these would also start
  showing the new disabled-row treatment under the proposed fix, with a `removed_by` of `null`
  (no explicit remover) — **recommend a deliberate, owner-approved wording decision** for this
  case specifically before shipping (e.g. a neutral "You're no longer in this group" rather than
  "You have been removed," since nobody explicitly removed them) rather than silently reusing the
  admin-removal wording for a system-driven change.
- **Ambiguous/conflicting records:** none were found (see §D) — there is no manual-review queue
  needed for this dataset as it stands today.
- **Rollback strategy:** the proposed migration is purely additive (one new nullable column, one
  function redefinition, optionally one RLS policy addition) and touches no existing data: rolling
  back means dropping the new column and restoring the prior `my_conversations()` definition from
  its last migration file — both are simple, data-safe operations, and neither would need to undo
  or restore any row, since nothing is deleted or overwritten by the fix itself.

---

## H. Testing plan

1. **Settle the core open question first:** have one real/test admin remove a real/test member
   from a group while that member's own client has (a) the Messages list open, (b) that specific
   chat open, and (c) the app closed/backgrounded — in each case, time exactly how long the group
   persists in their UI today, before any fix ships. This single test turns the "plausible/needs
   live check" items above into confirmed facts and should directly shape whether the real-time
   handler gap (finding 2) is as impactful as it looks on paper.
2. **Removal:** remove a member from a group; confirm (after the fix) the row still shows,
   disabled, with the correct notice; confirm they cannot send/receive new messages immediately.
3. **Re-addition:** remove, then re-add, the same person inside the 48-hour window; confirm the
   group returns to a normal (non-disabled) state and no duplicate row is created (already
   structurally guaranteed by the primary key, but worth a regression test given this is exactly
   the scenario the brief calls out as a correctness risk).
4. **Multiple removals:** remove, re-add, remove again the same person in the same group; confirm
   the single-row design keeps exactly one row and reflects only the latest state.
5. **48-hour expiry:** advance past 48 hours (e.g. a test row with `left_at` set 49 hours in the
   past) and confirm the group disappears from that person's list — while confirming every other
   member's own view of the group is completely unaffected.
6. **Historical records:** run the read-only audit queries above again after the fix ships and
   confirm the 74 already-old rows no longer appear for their respective people (should be
   automatic, per §G) with no backfill step needed.
7. **Multiple devices:** confirm the disabled/notice state is consistent across two devices signed
   in as the same removed person.
8. **Realtime:** confirm whether (and how quickly) an already-open chat window reacts to a live
   removal — directly resolves the one "plausible, not confirmed" security item above.
9. **Notifications:** confirm the new "you were removed" notice fires once, not repeatedly, and
   does not fire for a voluntary `leaveGroup()`.
10. **Security:** attempt to send a message, read a new message, fetch a new attachment, and open
    the group-info page as a removed person, both inside and outside the 48-hour window — all four
    should fail identically to how they do today (this fix must not loosen any of them, only the
    list-visibility query).
11. **Existing active-group functionality:** run the existing Vitest/Playwright suite
    (`npm run check:full`) plus a manual smoke pass on an unaffected, fully-active group to confirm
    zero regression for everyone who was never removed from anything.

---

## I. Proposed implementation PR plan

Kept deliberately small and focused, split so a review can separate "fixes a real gap" from
"product/UX polish":

- **PR 1 (core fix, small):** the `removed_by` column + migration, the `my_conversations()`
  redefinition (48h window), `removeGroupMember()`'s new `notify()` call, and the disabled-row
  rendering in `ConversationList`. This alone resolves findings 1–3 in the executive summary.
- **PR 2 (optional, separate sign-off needed):** extending `messages`/`message_translations` RLS
  to allow historical reads during the 48h window — only if the owner confirms this is actually
  wanted (brief's own wording was conditional: "only if permitted by the existing company access
  policy").
- **PR 3 (optional, product decision needed):** wording/behavior for the 21 silently-dropped
  (team-sync) rows — whether they get the same notice/window at all, and if so, with what wording.
- **Not recommended as part of this work:** anything touching `leaveGroup()`,
  `sync_employee_conversations()`'s own removal trigger logic, archiving, or deletion — none of
  these were found to need changes, and touching them would widen the blast radius for no
  confirmed benefit.

---

**This is the complete audit. Nothing has been implemented, deleted, or modified. Waiting for
explicit approval before any implementation PR is started.**
