# AGENT.md

Check the requested branch, worktree, commit and working-tree status before editing. Read [CURRENT_TASK.md](CURRENT_TASK.md) for the active handoff, then consult the relevant [design](DESIGN.md), [UX rules](docs/UX_RULES.md), [architecture guide](docs/architecture/travel-studio-boundaries.md) or [bug ledger](docs/BUGS.md). Keep Production, `main` and original workspace data protected within the authorized scope.

[AGENTS.md](AGENTS.md) is the Codex entry point and defines the UI preview workflow. This guide holds the project's operating and regression rules.

## Documentation Layout

Native Expense is the Budget runtime in the current codebase. Use `ExpenseWorkspace` with `expenseEditor` and `expenseTransport`. Preserve scoped refresh and editor handoff, atomic itinerary links, field lease authority (20 seconds clean, 60 seconds dirty), the 60-second Rates lease and planning-only quote updates. Preserve drafts, explicit participant exclusions, version checks and exact request IDs for unknown responses. See the [legacy retirement handoff](docs/2026-11-07-issue23-legacy-budget-retirement.md).

Keep the existing grouped table and right-side tabs. Planning uses one amount and participant editor, the existing payment pill and the footer save status. Preserve browser-native input undo and the existing Continue/Discard flow. The Budget UX rules cover removed workflows and payment behavior.

Root Markdown files are entry points:

- `AGENTS.md`: Codex entry point and UI preview rules.
- `AGENT.md`: project operating guide.
- `CURRENT_TASK.md`: current project status and active phase handoff.
- Keep `CURRENT_TASK.md` concise and use the implementation as the source for current behavior. Record the current branch, protected contracts, verified rollout state, validation limits and next step. Link detailed implementation and QA evidence from active handoffs and replace superseded status.
- `DESIGN.md`: current Formal desktop design rules. Desktop is the current development and acceptance priority; mobile/tablet design is deferred.
- `README.md`: general project README.

Current working documents live in `docs/`:

- `docs/BUGS.md`
- `docs/UX_RULES.md`
- `docs/DEV_SETUP_WINDOWS.md`
- Current phase analyses, rules, and closeout handoffs that are still actively referenced.

Historical documents live in `docs/archive/`, grouped by project area:

- Old discussions, superseded handoffs, completed layout audits, and obsolete drafts belong in `docs/archive/`.
- Completed `CURRENT_TASK.md` checkpoint logs are archived by project area, with an archive notice and working links. The live ledger links those archives; dated approvals and pending-rollout statements there are historical, not authorization or current status.
- Do not read `docs/archive/` by default when starting a task.
- Consult archived files only when the current task requires historical context that is not available in `CURRENT_TASK.md` or the active `docs/` files.
- The old `docs/gpt/` folder has been removed. Do not recreate it; place active documents in `docs/` and historical documents in `docs/archive/`.

When starting a new phase, read `CURRENT_TASK.md` first, then root `DESIGN.md` and only the relevant active files under `docs/`. For current UI scope and acceptance, follow `DESIGN.md`; older mobile-first direction below remains future context while mobile/tablet work is deferred.

## 1. Product Philosophy

This project is a collaborative travel planning tool. It is not a generic SaaS dashboard, not a pure recommendation site, not a pure expense app, and not a map-first product.

The product direction is travel-first UX:

- Desktop is for planning: denser layout, sidebar navigation, timeline + route context, budget review, accommodation management, member review, and owner settings.
- Mobile is for travel companion mode: quick access, bottom navigation, today view, next stop, budget glance, luggage checks, and minimal cognitive load while moving.
- The UI should feel calm, practical, and friendly. Avoid enterprise SaaS heaviness, marketing hero layouts, decorative dashboards, and overbuilt admin patterns.
- Stability matters more than novelty. The current priority is preserving login, collaboration, draft protection, and data permissions while improving MVP UX.

Current priorities:

- Stability and regression safety.
- UX polish on existing flows.
- Demo consistency with the formal UI.
- Clear separation between production data flows and mock/demo flows.

Not current priorities:

- AI itinerary generation.
- LINE bot.
- OCR receipt parsing.
- Native app.
- Fancy animation.
- Google Docs-style live text collaboration.
- Deep Google Maps route APIs.

## 2. Tech Stack

Actual current stack:

- React 18.3.1.
- Vite 5.4.x.
- Plain JavaScript with JSX. There is no TypeScript in the repo right now.
- Plain CSS in `src/styles.css` and feature stylesheets.
- Supabase JS v2. Check `package-lock.json` for the installed dependency version.
- dnd-kit is used for Timeline sortable drag preview: `@dnd-kit/core`, `@dnd-kit/sortable`, and `@dnd-kit/utilities`.
- Supabase Auth with Google OAuth.
- Supabase Postgres with RLS.
- Supabase Realtime through `postgres_changes`.
- Supabase Realtime Presence + Broadcast for authenticated Formal Timeline drag presence.
- Supabase Storage for attachments.
- Vercel for production deployment.
- Vercel SPA rewrites in `vercel.json`.
- A lightweight service worker in `design/sw.js` for shell/offline read behavior.

Important correction for future agents:

- Do not assume this is Next.js. It is currently a Vite SPA.
- Do not add TypeScript, Tailwind, Next.js App Router, or a component framework unless explicitly requested and migration scope is approved.
- Environment variables are Vite-style: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- For local Formal Google Maps configuration, use an untracked file such as `.env.local`. The map reads `VITE_MAP_PROVIDER`, `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_PLACES_ENABLED`.
- Never commit, print, log, or paste Google Maps API keys. Demo mode must remain static-only; Formal Google Maps work is gated by `MapPanel` / `GoogleMapProvider.lazy` and local or deployment env vars.
- Never put a Supabase service role key in frontend code.
- Windows / PowerShell encoding, `npm.cmd`, and Vite dev server startup notes are documented in `docs/DEV_SETUP_WINDOWS.md`.

Key files:

- `src/App.jsx` and `src/app/entryRoutes.js`: entry selection for Formal, Demo and public share.
- `src/app/FormalWorkspace.jsx` and `src/app/TripWorkspace.jsx`: Formal orchestration and active trip views.
- `src/components/timeline/` and `src/features/savedPlaces/`: shared Day Board and saved-place UI.
- `src/styles.css`: shared baseline styles and legacy page styling.
- `src/components/budget/` and `src/components/workspace/`: scoped desktop workspace UI and CSS; shared by Formal and local Demo.
- `src/lib/supabase.js`: Supabase client creation.
- `src/lib/draftAutosave.js`: local draft autosave utilities and hook.
- `src/lib/editLocks.js`: edit lock utilities.
- `supabase/migrations/*.sql`: schema, RLS, RPC, Storage, Realtime, edit-lock columns.
- `design/sw.js`: offline shell cache and static design-preview files.
- `vercel.json`: SPA fallback for `/demo` routes.

## 3. Architecture

The app is currently a single-page React app. It does not use a router package. Routing is manual and based on `window.location`.

### Route Branches

Routing priority in `src/App.jsx`:

1. `/demo` and the recognized Demo paths enter `DemoApp` through `MobileAccessGate` without Supabase Auth.
2. `?share=` uses `PublicShare` and `get_share_snapshot` when Supabase is configured. Public share opens directly on phones.
3. Other requests enter `FormalWorkspace` through `MobileAccessGate` when Supabase is configured. Formal handles auth loading, login and the signed-in workspace.
4. Public share and Formal show the configuration notice when their Supabase configuration is missing.

Protected rule:

- `/demo` must remain unauthenticated and must not call Supabase, Realtime, Storage, draft autosave, or edit lock.
- `?share=` must remain unauthenticated readonly.
- `/` must still require Google login unless using a valid share token or demo route.

### Container/View Pattern

Use the [architecture ownership guide](docs/architecture/travel-studio-boundaries.md) to locate feature state, Formal and Demo commands, shared views and cross-workspace handoff. Formal and Demo reuse the same panels with separate data sources.

## 4. Data Flow

Formal app data flow:

1. `supabase.auth.getSession()` initializes `session`.
2. `loadTrips()` queries `trip_members` joined with `trips` for the current user.
3. `activeTripId` selects the current trip.
4. `loadTripData(activeTripId)` loads all trip-scoped records in parallel:
   - `itinerary_items`
   - `itinerary_alternatives`
   - `accommodations`
   - `guide_items`
   - `todo_items`
   - `luggage_items`
   - `shared_luggage_items`
   - `attachments`
   - `pack_items`
   - `trip_members`
5. RLS filters what the user can see and mutate.
6. Local React state feeds view components.
7. Most mutations call Supabase then reload trip data; luggage applies canonical RPC results and performs scoped refresh only for conflicts/recovery.
8. Realtime also reloads trip data when relevant tables change.

`read_expense_snapshot` loads the native expense graph independently. Timeline, accommodation and settlement use projections from that graph. A valid same-account and same-trip cached graph supports viewing only until an authoritative read succeeds.

Offline read flow:

- `src/lib/offlineCache.js` owns `readOfflineTrips`, `writeOfflineTrips`, `readOfflineTripData`, and `writeOfflineTripData`. Cache envelopes/keys bind user + trip, expire after 12 hours and are cleared for the previous account on logout/account change. Private luggage is never persisted or recovered from these caches; old unscoped trip keys are removed, never imported. In-memory private rows survive short same-context outages.
- If network/Supabase reads fail, cached data is used as readonly-ish fallback.
- `design/sw.js` caches the shell and same-origin GET assets. This is lightweight offline read, not offline edit sync.

## 5. Auth Flow

Google OAuth is the only intended login method right now.

Key behavior:

- `LoginView` receives `onSignIn`.
- `signInWithGoogle()` calls `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } })`.
- `redirectTo` intentionally uses `origin`, not `href`, to avoid query string accumulation and redirect loops.
- `supabase.auth.onAuthStateChange` updates session and clears trip state on sign out.

Do not break:

- Google login.
- The unauthenticated Demo route.
- The unauthenticated Share route.
- Invite flow after OAuth redirect.

Invite flow:

- Owner creates a row in `trip_invites`.
- Invite URL is `?invite=<token>`.
- After login, `request_trip_membership` RPC is called.
- User becomes pending.
- Owner approves in members panel.

Only `request_trip_membership` should be directly callable from the frontend among membership helper RPCs. Do not call helper RPCs such as `can_read_trip`, `can_edit_trip`, `can_manage_trip`, `approved_trip_role`, `is_trip_owner`, `is_trip_member`, or `is_approved_trip_member` from frontend code.

## 6. Supabase Structure

Migrations are in `supabase/migrations`.

Applied migrations are immutable. For schema, RPC, permission or share snapshot changes, add a timestamped migration. Verify the target environment's migration ledger directly before reporting or applying a rollout. Use [CURRENT_TASK.md](CURRENT_TASK.md) for the recorded Staging and Production evidence.

Important tables:

- `trips`: trip metadata. Has both `title` and `name` for compatibility. Status is `planning`, `traveling`, or `settled`.
- `trip_members`: membership, role, approval state. Roles: `owner`, `editor`, `viewer`.
- `trip_invites`: owner-generated invite tokens.
- `itinerary_items`: timeline cards, with map/location fields and edit locks.
- `itinerary_alternatives`: alternatives attached to one itinerary card.
- `trip_saved_places`: revisioned saved-place board for the trip.
- `itinerary_stay_links`: links between itinerary visits and stays.
- Native Expense tables store expense items, participants, itinerary links and editor state. The frontend uses the existing expense RPCs rather than direct table writes.
- `accommodations`: one accommodation per stay, not one row per night.
- `todo_items`: in-app todo items.
- `guide_items`: reference guide links/notes.
- `luggage_items`: personal luggage, visible only to the owner user.
- `shared_luggage_items`: team gear with assignee-only readiness. `confirmed_by_owner` remains a legacy compatibility field, not current UI state.
- `pack_items`: older/general packing checklist used by Today/legacy packing flows.
- `attachments`: shared attachment metadata.
- `share_links`: readonly public share tokens.

Storage:

- Bucket: `trip-attachments`.
- Path convention: `trips/{tripId}/attachments/{targetType}/{targetId}/{timestamp}-{fileName}`.
- Bucket is private.
- Signed URLs are used when opening attachments.

RLS and private helpers:

- RLS is enabled on public trip data tables.
- Helper functions were moved into `app_private`.
- Public helper RPC execute permissions are revoked/hardened.
- RLS policies use `app_private.*` helpers internally.
- Frontend should rely on normal table queries/mutations and RLS, not helper RPC calls.

Share flow:

- Public `get_share_snapshot(share_token)` delegates to `app_private.get_share_snapshot`.
- It returns only trip, timeline, accommodations, and guide data.
- It must not expose budget, actual expense, settlement, personal luggage, shared luggage, member private data, or attachments unless explicitly redesigned.
- Share links are a readonly public view, not member invitations.
- Owner can manage share links.
- Editor can open the share dialog and copy an existing active share link.
- Viewer cannot open the share dialog.

Timeline map point rule:

- A destination / visit item can have `type`, category, or tag values that mean transportation, such as airport, station, parking, rental car, or port. It is still a destination for map markers, route-line visuals, sequence badges, coordinate parsing, and missing-coordinate counts.
- Only `item_type === "transport"` means a true transportation card. Do not use `type === "transport"` to clear coordinates, skip missing-coordinate counts, suppress destination markers, suppress route-line participation, or remove destination sequence numbering.

Formal Google Maps / Places rules:

- Demo / StaticMapProvider must remain static-only unless explicitly redesigned. Do not add Places requests, Google SDK behavior, Supabase writes, or provider-local Google objects to Demo.
- Formal Google Places search is gated by provider readiness, API key availability, Places library readiness, and the explicit Places env flag.
- Keep Places Autocomplete cost-guarded: short-input skip, debounce, IME guard, same-query guard, and session token reuse/reset all matter.
- Place Details must stay minimal unless a later cost review approves more fields. Current approved fields are `id`, `displayName`, `location`, and `googleMapsUri`.
- Autocomplete may use viewport `locationBias` from the current Google map bounds. Do not silently upgrade this to `locationRestriction` or strict bounds.
- Google-specific map objects should stay inside `GoogleMapProvider.lazy.jsx`; shared helpers should receive plain data such as `{ north, east, south, west }`.
- Places preview, pending POI marker/hint, and search overlays are provider-local UI only. They must not become itinerary markers, route-line points, sequence numbers, focus/scroll triggers, missing-coordinate inputs, or database writes.
- Editor `map_url` from Places details should remain the coordinate URL form `https://www.google.com/maps?q={lat},{lng}` so existing map URL validation can parse it.
- Save remains the only Supabase write for Places-to-itinerary flows. Do not add Geocoding, Reverse Geocoding, Text Search, Nearby Search, Directions, Routes, Distance Matrix, route cache, route summary, automatic transportation creation, packages, migrations, or API key/env commits without explicit approval.

Trip date data flow:

- The current Timeline model is still mixed: Day identity is derived from `day_index`, while `itinerary_items.date` is stored for compatibility and export/share consistency.
- `trip_days` has not been introduced yet. Do not assume stable Day row identity exists.
- Formal trip date changes must go through `updateTripDateRange()` in `src/features/trip/tripCommands.js`.
- `updateTripDateRange()` must call the centralized `apply_trip_date_change` RPC for production data changes. Do not directly update `trips.start_date` / `trips.end_date` from a new frontend path.
- `itinerary_items.date` must stay aligned with `trip.start_date + day_index`.
- Shortening that removes Timeline data must require explicit confirmation and must happen transactionally through the RPC path.
- Accommodation, Todo, Budget, Actual, Luggage, Guide, and Budget item bodies are not automatically date-shifted by trip date changes.
- UI settlement phase is derived by `deriveTripStage(start_date, end_date)`, not only `trips.status`.
- Header Date Popover and invite/member management must be locked in settlement phase.
- Developer Date Tool may override settlement phase date lock for testing, but it must still require owner permission and must not bypass active editor / dirty draft guards, dangerous shortening confirmation, or the RPC transaction path.
- Share / Export should filter out out-of-range Timeline items and derive display dates from `trip.start_date + day_index`.

## 7. Realtime Flow

`src/app/useTripSubscription.js` owns the main Formal trip subscription. Saved places subscribe through `src/features/savedPlaces/useSavedPlaces.js`.

The main channel uses the `trip-${activeTripId}` topic with a retry suffix when needed. It listens for `postgres_changes` on:

- `trips`
- `itinerary_items`
- `itinerary_alternatives`
- `accommodations`
- `itinerary_stay_links`
- `itinerary_route_overrides`
- `guide_items`
- `todo_items`
- `shared_luggage_items`
- `expense_signals`
- `attachments`
- `pack_items`
- `trip_members`

Most events call `loadTripData(activeTripId)`. Trip and membership changes may also call `loadTrips(activeTripId)`.

`expense_signals` invalidates the native expense snapshot through the scoped Budget refresh. Preserve the context guards and the recovery reads when Postgres Changes becomes ready.

Timeline collaborative drag presence uses a separate per-day channel:

```text
timeline-drag:{tripId}:{dayIndex}
```

Rules for Timeline drag presence:

- Formal authenticated app only.
- Demo must not connect to Supabase Presence or Broadcast.
- Presence is only the low-frequency "who is dragging" soft lock.
- Broadcast carries drag heartbeat, target/placement updates, and clear events.
- Remote drag presence disables same-day destination drag handles, but does not disable edit/delete/expand.
- Remote drag presence must not render a remote `DragOverlay`, ghost card, or local preview reorder.
- Official ordering still depends on existing reorder RPC success and the normal Realtime/reload path.
- Debug logs are gated behind `?debugPresence=1`.

Rules:

- Realtime sync is card/record-level, not text-level collaboration.
- Realtime should update lists when not editing.
- Realtime must not overwrite active form state.
- Avoid aggressive refetch that causes forms to unmount.
- If adding new tables, add RLS, `replica identity full` if needed, Realtime publication, load logic, and regression tests.

Known risk:

- Current Realtime strategy reloads broad trip data. This is simple but can interact badly with active forms if a component reinitializes form state on data changes.

Luggage exceptions (2026-10-26):

- Personal `luggage_items` has no persistent Realtime subscription. Approved users still save via invoker RPCs; successful mutations apply canonical returned records without reloading the whole trip.
- Shared luggage events use an 80ms coalesced, shared-only refresh. Reconnect refreshes both scopes; entering luggage, window focus, online and visible-page recovery refresh both. Personal cross-device changes converge at these points, not continuously.
- `src/lib/luggageSync.js` guards requests by account/trip generation and per-scope sequence, including whole-trip snapshots interleaved with RPCs. Do not restore the broad `loadTripData` callback for luggage events or bypass the guard.

## 8. Draft Autosave Flow

Draft utilities live in `src/lib/draftAutosave.js`.

Key functions:

- `getDraftKey`
- `saveDraft`
- `loadDraft`
- `clearDraft`
- `loadLatestDraftForEntity`
- `clearDraftsForEntity`
- `isDraftNewerThanServer`
- `detectRemoteConflict`
- `useDraftAutosave`

Draft key format:

`travel-planner-draft:{userId}:{tripId}:{entityType}:{entityId|new}`

Draft rules:

- Drafts stay in browser storage. Native Expense uses session-scoped storage in Formal and memory in Demo.
- Drafts must never sync to Supabase or Realtime.
- Active form state has priority over server state.
- Draft autosave can preserve unfinished local work across interruptions.
- Save success should clear the relevant draft.
- Cancel should clear/release only when user confirms discarding unsaved changes.
- Demo disables draft autosave.
- Reload / browser close should warn the user when there are unsaved changes.
- If the user still leaves after the browser warning, restoring the draft on the next visit is intentional behavior.
- Restored draft data is not considered saved data.
- Forms with explicit Save write on that action. Native Expense autosaves valid field-group changes through the existing lease and queue.

Forms currently using draft autosave include:

- Timeline item.
- Native Expense fields in Formal use session-scoped draft recovery.
- Accommodation.
- Todo.
- Guide.
- Personal luggage.
- Shared luggage.

Protected rule:

- Do not reinitialize default form values just because parent data reloaded.
- Do not use keys or conditional rendering that remount active forms during Realtime refetch.
- Any form fix must test save, cancel, route/tab switch, visibility change, and session refresh.

## 9. Edit Lock Flow

Edit lock utilities live in `src/lib/editLocks.js`.

Fields:

- `locked_by`
- `locked_at`

Tables with lock columns:

- `itinerary_items`
- `accommodations`
- `todo_items`
- `guide_items`
- `luggage_items`
- `shared_luggage_items`

Current timeout:

- `editLockTimeoutMs = 7 * 60 * 1000`.

Native Expense uses its own field-group leases through `expense_group_lease`.

Behavior:

- `acquireEditLock` updates one record with current user and timestamp.
- `isLockedByAnotherUser` prevents another user from editing an active locked record.
- `releaseEditLock` clears only if `locked_by` equals the current user.
- Update mutations use `updated_at` optimistic locking when `baseUpdatedAt` is supplied.

Rules:

- Lock only one card/record, never the whole site.
- Release lock after successful save.
- Release lock after confirmed cancel.
- Timeout should prevent permanent locks after browser crash or network loss.
- Demo disables edit locks.

Known risk:

- Lock release depends on form close/save paths. When changing forms, verify both save and cancel close the editor and release locks.

## 10. State Rules

Core state rule:

- Editing form state always wins over server/realtime state while the form is open.

Do:

- Keep form state local to the editor component.
- Use `formSeed` and `useDraftAutosave` carefully.
- Store `baseUpdatedAt` when opening an edit form.
- Return `{ ok: true }` from successful save callbacks so forms can close.
- Return `{ ok: false, conflict: true }` on optimistic-lock conflict.
- Clear draft only after successful save or confirmed discard.

Do not:

- Reset form state on every prop change.
- Mount/unmount active forms because list data reloaded.
- Call `setFormSeed(emptyForm)` before save actually succeeds.
- Let Realtime replace user input mid-edit.
- Let Demo use formal data hooks or Supabase callbacks.

## 11. UI Rules

Visual direction:

- Minimal.
- Calm.
- Practical.
- Travel-first.
- Rounded cards are okay but keep radius restrained.
- Use whitespace and clear information hierarchy.
- Avoid enterprise SaaS admin density on mobile.
- Avoid landing-page hero sections for the actual app.

Desktop layout:

- Left sidebar for navigation and trips.
- Main workspace for active trip.
- Timeline can pair with route and budget side panels.
- Budget uses a grouped table with right-side Statistics, Detail and Edit tabs.
- Accommodation has list/detail behavior.

Desktop Timeline:

- Map-open and multi-day modes share cards and editors. Preserve selected-day navigation, independent map and day-column widths, inner scrolling, and cross-day insertion and empty-day drop targets.
- The map toolbar, layers, Place Preview and saved-place panels use the workspace's glass styles. See [DESIGN.md](DESIGN.md#7-行程路線桌面工作區) and the [Timeline card specification](docs/timeline-card-ui-spec.md) before changing them.

Mobile entry:

- Full mobile and tablet redesign is deferred. Phones show the desktop-access notice on Formal and Demo, with Continue remembered per browser. Public share bypasses the notice.

Existing sections:

- Today / 總覽
- Timeline / 時間軸
- Budget / 預算
- Accommodation / 住宿
- Todo / 待辦
- Luggage / 行李
- Settlement / 結算
- Settings / 設定

## 12. Demo / Mock Flow

Demo route:

- `/demo`
- `/demo/timeline`
- `/demo/budget`
- `/demo/accommodation`
- `/demo/todo`
- `/demo/luggage`
- `/demo/settlement`

Vercel rewrite:

- `/demo` and `/demo/:path*` rewrite to `/index.html`.

Demo design:

- Demo uses local mock data and React state.
- Demo keeps trip data in memory and uses the static map. Keep Supabase, Auth, Realtime, Storage, draft autosave and edit locks out of Demo data flows.
- Refreshing Demo resets trip mock data. The shared phone entry gate may retain its Continue preference in browser storage.
- Demo is for UI/UX/state-flow inspection by GPT/testers who cannot log in.
- Demo should look like the formal app as much as possible.

Demo currently covers:

- Timeline with shared Day Board cards and editors, a static map and saved places. `/demo/timeline?dayBoardPreview=1` opens the multi-day example.
- Budget with the shared expense workspace and memory-only mock data.
- Accommodation, Todo Guide, personal and shared Luggage, and Settlement.

Demo banner:

- Must clearly show that operations are not saved permanently.

Protected rule:

- Do not connect Demo callbacks to production Supabase functions.
- Do not import formal hooks that mutate Supabase into Demo.
- If UI diverges, prefer extracting/parameterizing view components over creating a second simplified UI.

## 13. Features Completed

Completed or substantially implemented:

- Google OAuth login.
- Trip creation.
- Trip list and active trip selection.
- Owner/editor/viewer membership model in schema/RLS.
- Invite link flow with pending approval.
- Owner approval/rejection.
- Supabase Realtime subscriptions for trip-scoped tables.
- Timeline CRUD.
- Timeline same-day reorder and cross-day moves using dnd-kit previews and the Formal transaction paths in the scheduling section.
- Timeline collaborative drag presence for authenticated Formal users, using Realtime Presence + Broadcast without database writes.
- Timeline alternatives.
- Timeline map URL/link fields.
- Native expense creation, editing, payment status and itinerary links.
- Per-person pricing, total split and custom participant shares, with self-pay and multiple advance payers in planning.
- Settlement calculation and simplified transfers.
- Accommodation CRUD.
- Todo CRUD and completion.
- Guide CRUD.
- Personal luggage CRUD/toggle with privacy via RLS.
- Shared luggage CRUD/toggle with assignee packed and owner confirmation.
- Private attachment access and deletion, with receipt uploads handled through the Expense receipt flow.
- Share links and public readonly share snapshot.
- Lightweight offline read/cache.
- Demo pages for Timeline, Budget, Accommodation, Todo Guide, Luggage and Settlement.
- Draft autosave utilities and form integration.
- Record-level edit locks and optimistic locking.

## 14. Features Still In Development

Areas still evolving:

- Full mobile and tablet workspace redesign.
- Stronger separation of containers from presentational views.
- Continued Demo and Formal parity where the workflows share UI.
- Conflict UX beyond a simple notice/prompt.
- Better Realtime granularity to avoid broad reloads.
- More robust offline read UX and cache invalidation.
- Full share route/path design beyond query token.
- Polish for viewer role UI and disabled affordances.
- Better empty/loading/error states.
- More automated regression tests.

Reserved for later:

- Offline editing and sync conflict merge.
- OCR.
- LINE/Email/Push notification.
- AI itinerary generation.
- Deep maps/routing API integration.

## 15. Known Issues and Risk Areas

Known issues / risks observed in the project history:

- Draft restore edge cases: old drafts can reopen or repopulate fields if not cleared correctly after save/cancel.
- Edit state edge cases: save/cancel can fail to close forms if callbacks do not return `{ ok: true }` or if state is reset in the wrong order.
- Realtime refetch can reload broad data and may interact with active form state.
- Luggage personal/shared forms have had state-contamination bugs before. Keep personal and shared state separate.
- Demo and formal UI can drift if new UI is added only to one side.
- Some terminal output on Windows may display Chinese as mojibake even when source/build is valid. Use build/browser verification instead of trusting PowerShell display alone.
- Keep feature changes in the owner named in the architecture guide.
- Some legacy concepts still coexist: `pack_items` and newer `luggage_items/shared_luggage_items`.
- The repository has Node, Playwright and SQL regressions. Match the relevant tests to the changed behavior and record what was exercised.

When fixing bugs:

- Fix one class of issue at a time.
- Start with P0 data-loss or stuck-editor bugs.
- Avoid broad rewrites.
- Verify formal app and Demo separately.

## 16. Protected Areas

Do not casually modify these without a focused reason and regression plan:

- Auth flow in `useAccountSession` and `FormalWorkspace`, especially Google OAuth `redirectTo: window.location.origin`.
- Demo routing before auth checks.
- Share flow and `?share=` branch.
- Invite flow and `request_trip_membership`.
- RLS helper migration design (`app_private` helpers and revoked public helper RPCs).
- Realtime subscription effect.
- `loadTrips` and `loadTripData` data shape assumptions.
- `useDraftAutosave` behavior.
- `editLocks.js` behavior and lock timeout.
- `updateWithConflictCheck` optimistic locking.
- Storage bucket/path assumptions for attachments.
- Personal luggage RLS/privacy assumptions.
- Shared luggage assignee/owner update rules.
- Vercel `/demo` rewrites.
- Service worker caching behavior.

Never:

- Expose service role keys.
- Call private/helper permission RPCs from frontend.
- Bypass RLS by moving auth logic only into frontend checks.
- Let Demo write production data.
- Replace broad app architecture in one pass.

## 17. Coding Rules

General:

- Prefer small, scoped edits.
- Preserve existing data shapes unless migration scope is explicit.
- Follow current React/plain JS style.
- Do not introduce new frameworks or architecture layers casually.
- Do not convert to TypeScript/Tailwind/Next.js without explicit approval.
- Do not duplicate UI; extract view components carefully when needed.
- Keep production data callbacks separate from Demo local-state callbacks.
- Keep comments short and only where they reduce confusion.

Code modification:

- For existing files, prefer `apply_patch`.
- Prefer minimal targeted edits.
- Prefer modifying only the affected JSX/CSS block.
- Avoid PowerShell full-file replacements.
- Avoid `Get-Content | Set-Content` rewrite flows.
- Avoid Node one-liner whole-file rewrites.
- Avoid regex-based global replacements.
- Avoid whole-file rewrites unless explicitly required.
- Whole-file rewrites are allowed only when creating a new file, creating a new migration, replacing a document intentionally, or doing a large refactor explicitly approved by the user.

Forms:

- Save callbacks should return `{ ok: true }` on success.
- On conflict, return `{ ok: false, conflict: true }`.
- Active forms should not be reset by Realtime or refetch.
- Use stable draft keys with user, trip, entity type, and entity id/new.
- Clear drafts on successful save.
- Release locks on successful save or confirmed cancel.

Supabase:

- Add RLS for every new public table.
- Add select policies required for updates.
- Use `app_private` helpers inside policies.
- Do not expose helper functions as frontend RPCs.
- If adding storage paths, update Storage RLS.
- If adding Realtime tables, update publication and subscription handling.

UI:

- Desktop may be denser; mobile should be simpler.
- Do not add decorative hero/marketing UI inside the app.
- Do not bury core travel actions behind complex menus.
- Avoid text overflow and cramped mobile controls.

## 18. Timeline Scheduling Planner

Timeline time-affecting operations use the unified scheduling contract:

- A destination is valid only when both `start_time` and `end_time` exist (Timed), or neither exists (Untimed). Partial time is invalid and cleanup migrations must normalize legacy partial rows before enforcing the constraint.
- Existing-card time edit, Timed/Untimed restore or clear, normal transport add/edit/delete, and destination reorder must call the same Planner semantics. Do not add independent continuation algorithms to UI handlers.
- The affected segment removes historical gaps, preserves destination durations, leaves earlier content unchanged, and stops at the next fixed destination.
- Fixed-boundary fit includes a valid incoming transport duration. Fixed or 24:00 overflow converts only the non-fitting suffix to Untimed; no other operation may automatically create Untimed destinations.
- Untimed destinations keep visual order and are transparent to time continuation. Remove a transport when either endpoint becomes Untimed or the two visits cease to be adjacent in the same direction on one day. Include valid travel time before deciding overflow.
- Only complete `normal_pair` transport rows are active. Do not restore `tail_pending`, `tail_promoted_pair`, tail transport UI, or tail-promotion helpers.
- Pure time shifts do not require confirmation. Automatic Untimed conversion or implicit transport removal does.
- Demo may apply the JavaScript Planner result to local React state. Formal same-day scheduling goes through `submitTimelineSchedule` and `apply_timeline_schedule_operation_link_safe`. The transaction validates the day manifest and versions, locks deterministically, recalculates server-side and applies the operation with its links.
- Formal cross-day moves go through `submitCrossDayMove` and `move_timeline_visit`. Preserve the confirmations for removed transport pairs and automatic Untimed conversions, validate both days and retain visit IDs and valid links. Never restore suspended transport rows or recreate deleted pairs automatically.
- `preview_result` is advisory only. Never use a frontend batch as write authority, and do not restore client-side compensation/rollback as the transaction model.
- Timed insertion uses the atomic schedule RPC to confirm any broken pair. Keep the supplied time and skip auto-continuation.
- Do not call the legacy Phase 4 reorder RPCs or recreate `timelineAutoContinuation.js` / `timelineTransportationConflicts.js`.

See the [Timeline workspace rules](docs/UX_RULES.md#timeline-workspace-ux-rules), the [Phase 6 time model](docs/2026-08-09-phase-6-1-time-model-and-auto-scheduling-rules.md) and the Issue #77 rollout in [CURRENT_TASK.md](CURRENT_TASK.md).

## 19. Regression Testing Checklist

Always run:

- `npm.cmd run build`

Automated smoke:

- Run the relevant Node, Playwright or isolated SQL regressions for the changed paths. See [Travel Studio QA](.github/workflows/qa-regression.yml) for the CI test groups.
- Run `npx.cmd playwright test` after changes touching route branching, Demo, Share View, TripHeader, or app shell loading.
- The smoke suite covers the app shell, Demo and public share. Focused Day Board and phone-entry regressions live in `tests/day-board-resize.spec.js` and `tests/mobileAccessGate.spec.js`.

For auth/permissions changes:

- Unauthenticated `/` shows login.
- Google login still redirects correctly.
- `?invite=` still creates pending membership after login.
- Pending member cannot edit.
- Viewer cannot edit.
- Editor can edit content but cannot owner-only actions.
- Owner can approve members, invite, share, delete trip.
- User cannot see trips they are not a member of.

For Realtime/draft/lock changes:

- Edit Timeline, switch browser tab, return: unsaved text remains.
- Save after returning: form closes, draft clears, lock releases.
- Cancel after edits: prompt appears only when unsaved changes exist.
- Other user editing same card should lock only that card.
- Lock timeout does not permanently block editing.
- Realtime update with no active form refreshes UI.
- Realtime update while editing does not overwrite form.

For budget changes:

- Create a named expense, edit it through the sidebar and verify confirmed autosave.
- Check participant splits, payment mode and the paid/unpaid toggle on the same expense.
- Check itinerary links and settlement totals when the change affects them.
- Verify selection, focus, leave protection and peer-held controls when those paths are affected.

For luggage changes:

- Personal add/edit/save/cancel returns to add mode.
- Personal input clears after save.
- Personal and shared form state do not contaminate each other.
- Personal luggage remains private.
- Shared assignee can toggle `packed_by_assignee`.
- Owner/editor can manage shared items.
- Owner can confirm shared item.

For attachments:

- Accommodation details allow opening and deleting existing attachments with the applicable permissions. Verify that no upload control is offered.
- Open uses signed URL.
- Delete removes Storage object and metadata.

For share:

- Owner creates share link.
- Public `?share=` loads without login.
- Share page is readonly.
- Share page does not show budget, actual expenses, settlement, luggage, or member private data.

For Demo:

- Unauthenticated `/demo/timeline`, `/demo/budget`, `/demo/luggage` load without login.
- Demo banner is visible.
- Demo operations update React state only.
- Refresh resets mock data.
- Demo does not create Supabase/Auth/Storage/Realtime network requests.
- Demo UI remains close to formal UI.

For mobile:

- Formal and Demo show the phone notice before the workspace. Continue opens the requested workspace and is remembered on reload.
- Public read-only share opens directly.
- Budget cards remain readable.
- Luggage tabs/controls work with one-hand use.

## 20. Project Workflow

Feature flow:

1. Read existing code paths first.
2. Identify whether change belongs in production container, view component, Demo container, migration, or style.
3. If schema changes are needed, design RLS at the same time.
4. Implement the smallest useful slice.
5. Keep Demo parity if the feature affects timeline/budget/luggage UI.
6. Run build and targeted manual checks.
7. Report the actual checks and remaining acceptance. Label local, hosted Preview, live Staging and Production evidence separately. When handing off a Preview, provide a direct link to the requested entry page and identify the tested commit.

Bug fixing flow:

1. Reproduce or inspect the exact flow.
2. Classify severity: data loss/stuck editor/auth breakage are P0.
3. Fix one bug class at a time.
4. Avoid touching unrelated sections.
5. Test save, cancel, refetch, Realtime, and mobile navigation if forms are involved.

Regression audit flow:

1. Check console/build errors.
2. Check auth route and demo/share route branching.
3. Check major CRUD forms.
4. Check draft/lock cleanup.
5. Check Realtime reload behavior.
6. Check RLS assumptions if database or policy code changed.

Demo testing flow:

1. Open `/demo/timeline`.
2. Add/edit/delete a timeline item.
3. Expand details and map URL.
4. Open `/demo/budget`.
5. Add/edit/delete a planning expense and check its paid/unpaid toggle.
6. Verify the sidebar and draft behavior for the changed flow.
7. Open `/demo/luggage`.
8. Add/edit/delete/toggle personal and shared items.
9. Confirm no Supabase/Auth/Storage/Realtime requests.

Mobile testing flow:

1. Test narrow viewport.
2. Confirm bottom navigation.
3. Confirm forms are not clipped.
4. Confirm card text wraps cleanly.
5. Confirm touch targets are usable.

## 21. Current Direction for Future Agents

The project should keep moving toward a stable MVP architecture:

- Better container/view separation.
- Consistent Demo as mock-data version of formal UI.
- Stronger form lifecycle guarantees.
- More careful Realtime behavior.
- Protection of the phone entry and public share flows while the full mobile workspace redesign is deferred.
- Stable RLS-backed permissions.

When in doubt, protect the core behaviors first:

- Google login works.
- Users only see trips they are allowed to see.
- Owner/editor/viewer permissions remain correct.
- Realtime does not destroy local edits.
- Draft autosave prevents losing unsaved work.
- Edit locks only lock one record.
- Demo remains safe, local, and unauthenticated.
- Share links remain readonly and privacy-preserving.
