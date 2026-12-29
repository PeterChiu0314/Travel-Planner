# UX_RULES.md

This product is a collaborative travel planner. UX decisions should serve real travel behavior, not generic SaaS patterns.

## Product Philosophy

- Desktop = planning.
- Mobile = travel companion.
- Travel-first UX beats dashboard-first UX.

The product should feel calm, practical, and ready for use before and during a trip.

Do not make it feel like:

- Generic SaaS.
- ERP.
- Accounting software.
- Admin backend.
- Marketing landing page.

## Travel Reality

Users will use this while:

- Walking.
- Riding transit.
- Switching between map, chat, browser, and this app.
- Checking plans with one hand.
- Editing quickly before moving again.
- Returning after the browser/app was backgrounded.

Therefore:

- Quick readability matters.
- Editing safety matters.
- One-hand mobile UX matters.
- Important information must survive app switching.
- Users should not feel that the page refreshed or lost their place.

## Desktop UX Rules

Desktop is for planning and review.

Do:

- Allow higher information density than mobile.
- Use sidebar navigation.
- Keep timeline, route/map context, and budget context visible where useful.
- Support scanning, comparison, and repeated edits.
- Use structured panels, cards, and clear headings.

Do not:

- Make it feel like an enterprise dashboard.
- Overuse tables for travel content.
- Hide core planning actions behind complex menus.
- Add decorative hero sections inside the app workspace.
- Add analytics-style widgets that do not help planning.

## Mobile UX Rules

Mobile is for travel companion mode.

Do:

- Prioritize Today mode.
- Keep bottom navigation simple.
- Minimize taps for common travel actions.
- Make controls thumb-friendly.
- Show essentials first, details second.
- Prefer cards and expandable sections over dense grids.
- Keep text readable outdoors and in motion.

Do not:

- Shrink desktop tables onto mobile.
- Require precise tapping for common actions.
- Show too many panels at once.
- Force users through modal chains.
- Put primary travel info below low-value controls.

Mobile should prioritize viewing and quick actions, not full planning.

## Timeline UX Rules

Timeline is the core planning flow.

Do:

- Use card-based readability.
- Sort naturally by date and time.
- Keep the visit note preview on one line with ellipsis. Repeat the complete note below the divider with original line breaks. Omit legacy transport notes and addresses from visit details. Standalone transportation cards keep their own notes.
- Let details expand from the card.
- Keep map links easy to open.
- Keep route/map context available on desktop.
- Treat transportation-category places such as airports, stations, parking lots, rental-car points, and ports as destinations when they are visit cards: they should keep markers, route-line participation, and destination sequence numbers when they have valid coordinates.
- Use the entire leading sequence and category icon column as the desktop drag handle. Keep card selection, editing and action clicks separate.
- When the map is open, constrain drag previews vertically to the active Day Board below the date header. When the map is collapsed, allow eligible visits to move by their leading handle between boards, including preview and empty days. Keep the selected day, show the insertion line and scroll horizontally near the edges. Keep fixed visits and transport cards in place. Confirm both days together only for transport removal or automatic conversion to Untimed.
- Keep transportation cards visually attached to their semantic visit pair during drag preview, but do not make transportation cards themselves draggable.
- For collaborative drag presence, keep the remote signal quiet: show who is dragging, show a muted insertion line when available, and disable same-day destination drag handles only while the foreign drag is active.
- Treat collaborative drag presence as a soft coordination hint, not as official order state.
- In both desktop layouts, edit existing visits in place. Keep the number and icon aligned with the reading view. Put time first, then destination and type, then the note. Give duration its own row when space is tight. New desktop visits share the same fields with a visible 「新增行程」 heading at the top left. Mobile keeps type and destination first.
- Keep visit time input on a 24-hour, five-minute system. Hours and minutes must be independently focusable and adjustable by typing, arrow keys, and wheel; provide a custom scrollable menu with multiple visible time options rather than relying on browser-native `datalist` UI, and do not add plus/minus controls.
- Use the [Timeline card specification](timeline-card-ui-spec.md#6-visit-addedit-interface) for field heights, responsive thresholds and footer actions. Preserve auto-growing notes.
- Preserve the existing start/end/duration linkage and overlap validation when changing the editor UI.
- Keep one ordinary Save action for time edits. The unified Planner automatically repacks the affected downstream segment; do not restore a separate manual "接續" action.
- Use complete Timed or complete Untimed states only. Affected segments remove historical gaps while preserving visit duration; fixed/24:00 overflow are the only automatic Untimed reasons.
- Confirm only major scheduling effects: automatic Untimed conversion or implicit transport removal. Pure time shifts save without an extra dialog.
- Keep Untimed cards in their chosen visual position. Transport cannot cross an Untimed card and tail transport is not a supported user-facing state.

Do not:

- Make Timeline feel like a CRUD table.
- Keep add/edit forms always visible if formal UI uses card actions.
- Hide the next stop behind too many taps.
- Overload cards with every field by default.
- Let drag preview behavior write formal ordering data before drop.
- Let a whole visit card become a drag handle if that interferes with expand, edit, delete, lock, or link interactions.
- Render remote drag overlays, ghost cards, or remote preview reordering from presence/broadcast data.
- Let collaborative drag presence replace reorder RPC validation or merge multiple users' local previews.
- Let Phase 6 preview batches become authoritative writes; formal apply must recalculate against a current full-Day revision.
- Restore the removed tail-transport insertion/promotion UI, transportation-pair conflict dialog, or manual continuation button.

## Timeline Workspace UX Rules

The desktop Timeline Workspace combines Day navigation, Day Boards, and route/map context. Its layout should stay stable while the map opens and closes.

Do:

- Keep Day Tabs outside the Header while visually aligning them directly below it.
- When the map is expanded, limit Day Tabs to the Day Board column and let the map surface own the full right side from the top of the workspace.
- When the map is collapsed, let Day Tabs and the multi-day Day Board use the full workspace width.
- Keep the map toggle in a stable workspace-relative position; tab count and tab scrolling must not move it off screen.
- Give Timeline scroll ownership to the inner Day Board. Avoid competing page, workspace, and panel scrollbars.
- Keep Day Tabs clickable and draggable. Dragging must not accidentally switch days.
- Use real transparency masks for overflowing Day Tabs; do not simulate fading by painting over tabs with guessed background colors.
- Hide an edge hint when its corresponding scroll direction is no longer available.
- Keep selected Day Boards slightly inset after automatic horizontal positioning so edge controls do not cover card content.
- Keep the thin selected outline when switching between the desktop map and multi-day layouts. Share the desktop visit and transport styles in both layouts. Use the same inline editor and curled corner for the selected day in both layouts.
- Let expanded visit details use the card width below the divider without changing the compact information layout above it.
- Keep the Wallet heading and content-width expense or budget tags together when space permits. Omit the amount divider on desktop. Keep the Files heading, divider and read-only alternative summary clear of the lower-right page corner.
- Use familiar Lucide icons for lock, edit, delete, add, map, route, and directional actions, with accessible labels or tooltips.
- Keep the alternative and main visit in one draft until Save. The folded corner switches an existing alternative only. Hover and focus are visual cues. Turn the page only on successful activation, then restore the small fold even under a stationary pointer. Preserve reduced motion, keyboard operation and fixed-visit restrictions.
- Use Timeline-specific selectors for layout overrides instead of changing global `.panel` or `.content-grid` behavior.
- Keep Formal Timeline and `/demo/timeline` on shared components and shared Timeline CSS.

Do not:

- Put Day Tabs inside the Header merely to achieve visual continuity.
- Let Map-expanded and Map-collapsed modes drift into separate card designs.
- Add background-colored edge overlays that only match one workspace state.
- Let navigation buttons cover visible scrollbars or important card content.
- Create Demo-only workspace wrappers or grid rules that hide Formal layout regressions.
- Introduce Google Map, route calculation, new sorting semantics, or transportation insertion behavior as part of layout-only polish.

## Timeline Map / Places UX Rules

Formal Google map search should help users add real places without making the map feel like an accidental write surface.

Do:

- Keep Places search as a Formal Google map feature; Demo should stay static unless explicitly redesigned.
- Keep Autocomplete suggestions biased toward the current map viewport when available, but treat this as a soft ranking hint.
- Let users pan/zoom the map without triggering search requests by itself.
- Use marker-anchored overlays for selected Places preview and pending POI confirmation so dialogs feel connected to the map location.
- In map-only mode, keep the itinerary pane closed while selecting, previewing or collecting a place. Open it and scroll to the new editor when the user confirms Add to itinerary on the preview.
- Keep the editor prefill parseable by the existing map URL validation, using `https://www.google.com/maps?q={lat},{lng}` for Places-derived coordinates.
- Preserve user input on failed Place Details fetches so the user can adjust the search.
- Show editor point status and actions without exposing place names, addresses, coordinates, or full Map URLs in the collapsed point section.
- Open the main map controls through `更多設定` → `地圖點位`. Keep the alternative map section open. Both use the same point adjustment, search/replace and URL controls.
- Reuse the existing map-pick and Places search/preview lifecycles for Adjust Point and Search/Replace; keep their results in the active editor draft until Save.
- In the main editor, apply a complete Google Maps URL on blur or Enter. In the alternative editor, Enter applies the URL and the map section stays open. Show parse errors inline.
- During Search/Replace, mask non-Map UI while keeping the Map, Places suggestions, preview, confirmation, and cancellation controls interactive.

Do not:

- Turn viewport bias into strict bounds or `locationRestriction` without an explicit product decision.
- Treat a POI click as consent to fetch details or open an editor; use a lightweight pending marker/hint confirmation first.
- Let Places preview markers, pending markers, or search overlays participate in itinerary markers, route lines, sequence numbering, Timeline focus/scroll, missing-coordinate counts, or database writes.
- Add rich Place Details fields, address autofill, Text Search, Nearby Search, Geocoding, Directions, Routes, Distance Matrix, route summaries, or automatic transportation creation as part of search UX polish.
- Write Supabase data before the user saves the existing Timeline editor.

## Transportation Card UX Rules

Transportation cards complete the travel flow between visit cards.

Do:

- Keep transportation cards compact. One click expands the card. On desktop keep the dashed connector and icon centered and stationary while expanding or collapsing.
- Render valid transportation cards only between their adjacent `from_item_id` / `to_item_id` visit pair.
- Treat only true transportation cards as transportation cards. A visit/destination whose category or type is transportation is still a destination, not the small connector card between visits.
- Keep invalid transportation cards visible in the Day warning area below the date header and above the first normal visit card.
- Use one shared lightweight warning pattern for transportation warnings.
- On desktop, replace the transport icon with CircleAlert and tint its ring and the capsule muted red. Keep the underlying transport category intact.
- In expanded state, show the warning reason and available actions.
- For general warnings allow confirm, edit and delete. Keep the card expanded after confirmation.
- For invalid pair warnings, allow expand/edit/delete, but do not show confirm because confirming cannot repair placement.
- Keep insert zones lightweight so they do not break Day Board card density.
- Keep Demo Timeline behavior aligned with the formal Timeline.

Do not:

- Hide invalid transportation cards silently.
- Force invalid transportation cards into the wrong gap.
- Use large alert panels, modals, toasts, or full-width error banners for transportation warnings.
- Add drag repositioning before Phase 3.4.
- Let transportation cards support alternatives or flip-card behavior; alternatives remain visit-only.

## Trip Date UX Rules

Trip dates affect Timeline visibility, share/export consistency, and potential data deletion.

Do:

- Treat trip date changes as a high-impact flow.
- Show a preview before changing dates.
- Require explicit confirmation before shortening deletes Timeline data.
- Keep Timeline item display dates aligned with `trip.start_date + day_index`.
- Remind users that Accommodation and Todo dates are not automatically changed.

Do not:

- Let normal date editing silently hide or delete Timeline data.
- Let Header Date Popover modify dates during settlement phase.
- Treat fixed visit cards as immune from confirmed trip shortening.
- Introduce a second normal date editing path outside the Header Date Popover.

## Settlement UX Rules

Settlement phase means the trip is effectively completed or archived for normal editing.

Do:

- Lock normal trip date editing during settlement phase.
- Lock invite and member approval actions during settlement phase.
- Keep readonly sharing available during settlement phase.
- Design a deliberate "reopen trip" flow if settled trips need normal editing in the future.

Do not:

- Use Header Date Popover to reopen or reschedule a settled trip.
- Block readonly sharing just because the trip is in settlement phase.
- Confuse share links with member invitations.

## Share UX Rules

Readonly sharing is for showing the trip, not collaborating on it.

Do:

- Keep share links as a single primary link in the UI.
- Let owners create, enable, disable, and copy share links.
- Let editors open the share dialog and copy an existing active link.
- Keep viewers out of the share dialog.
- Keep the public share page unauthenticated and readonly.
- Keep sensitive collaboration data out of Share View.

Do not:

- Expose Budget, Actual Expense, Settlement, Luggage, member private data, or private attachments in Share View unless the product explicitly redesigns sharing.
- Let editors create, enable, or disable share links.
- Treat a share link like a member invite.

## Budget UX Rules

The current design and acceptance scope is desktop planning. Use the grouped table and the Statistics, Detail and Edit tabs. Keep Formal and Demo visually consistent. See [desktop design](../DESIGN.md#91-預算管理2026-11-08-更新) and [current handoff](../CURRENT_TASK.md).

- Select an item with a single click. Edit through the sidebar. Search, filters and group collapse affect the list, while statistics still use the full trip.
- Drag the left handle to sort an item before or after an anchor, or drop it on a category heading to append. The insertion preview takes up the source's space and the surrounding rows animate into place. For whole-group moves, the target includes the heading and all visible rows. Planning and actual views share trip ordering. Search, payment filters and multi-select suspend dragging. With a focused handle, use Space to pick up or drop, arrow keys to move, and Escape to cancel.
- A peer drag keeps the original row in place. The left handle becomes a Move icon in the same color as its single collaboration outline. Other rows and independent editor fields remain available. A drop uses the authoritative snapshot after confirmation. If the response is lost, verify the original request before allowing another drag.
- Use the row-end × to confirm single-item deletion. Multi-select replaces × with checkboxes, and the header selects only filtered, expanded rows. Search, payment filter and budget/paid view changes clear the selection; collapsed rows are deselected. Confirm batch deletion once, and report successes, failures and unconfirmed writes separately. Keep unconfirmed or failed rows selected when they remain visible.
- Copy within the same trip. Preserve the saved budget and eligible shares, title with a copy suffix, category, note and itinerary links. The new item is unpaid and self-pay; paid amounts, payer records and settlement history stay with the original. Retry an unconfirmed copy with its original request ID to avoid duplicate items.
- Edit itinerary links in the Mini Dayboard. The side panel summarizes linked stops and offers quick removal. Horizontal dragging and scrolling browse the Days. Search and category filters only change the visible cards. Selections autosave after admission to the links session. X and Escape flush pending edits. Returning to the same dialog from a background tab can acquire a new lease once after checking the latest snapshot. A peer editing links disables the entry for that expense while independent fields remain available.
- Add Item opens a local draft. A valid trimmed name starts creation. A name alone is enough to create an item with no amount. An untouched draft can close silently. An unnamed draft with other input uses the existing Continue/Discard dialog. Continue focuses the name field. See [named creation](2026-11-05-issue19-named-creation.md).
- Use one amount and participant editor in planning. Keep per-person pricing, split total and custom shares. Leaving custom mode collapses the participant list. Distinguish an unset amount from zero and preserve explicit participant exclusions. New planning edits store whole original-currency amounts and shares. Existing decimal values retain their precision until edited.
- Disable browser autocomplete on Budget inputs. When saving a custom split, deselect members whose share is blank. Keep explicit zero amounts. An entirely blank split remains a draft.
- The item list, category subtotals and sidebar amounts use the signed-in member’s allocation. An excluded member or an invalid allocation shows `—`. Statistics opens in the signed-in member’s view and also supports trip averages, other members and trip totals.
- Member approval and removal update eligible unpaid budgets in the same transaction. Approval adds only the newly approved member, with a zero share in a custom split. Removal redistributes among existing selections. If the last participant or payer leaves, require a new selection before payment. Paid history retains historical participants and payers for settlement.
- Keep payers separate from participants. New items default to `各自付`. `代付` supports one or more payers. The payment pill toggles `未付款` and `已付款` on the same item, retaining payment settings. Planning uses this single editor and omits a separate paid form, difference display, Source, Receipt and custom saved-data Undo. Native input undo remains available. See [payment allocations](2026-11-06-issue21-payment-allocations.md).
- Autosave valid changes by field group through the existing lease and queue. Keep normal saving quiet apart from the planning footer status, which reflects server confirmation. A pricing-mode click can save and release its lease after confirmation. Continued input keeps the lease. Preserve active input through refresh and Realtime updates. Unsaved edits and unknown responses go through the existing leave guard, and uncertain writes retain their original request ID for recovery.
- Idle fields look available. Peer-held controls stay readable but disabled, with the collaborator color and an identity hint. Row selection and collaborator outlines indicate presence. Edit access requires the existing group authority and a verified snapshot.
- Use the existing Sonner notification for sync failures. Retry verifies the affected data before restoring edit access. If an authoritative read fails, a valid same-account, same-trip cache is for viewing only. Without a snapshot, show the scoped expense retry. See [Preview regression fixes](2026-11-07-issue24-preview-regression.md).
- Keep Budget editing and refresh scoped to Budget. Timeline owns scheduling, and server transactions preserve expense links when itinerary items move or remove the affected link when an item is deleted. See [domain isolation](2026-11-07-issue23-domain-isolation.md).

## Luggage UX Rules

Luggage is a quick check tool.

Do:

- Separate personal luggage from team shared items.
- Keep personal and shared state flows separate.
- Make packed/unpacked state obvious.
- Support the shared item dual confirmation flow:
  - assignee packed
  - owner confirmed

Do not:

- Leak personal luggage to other members.
- Mix personal and shared form state.
- Make checking items require opening an editor.

## Demo UX Rules

Demo is a mock-data version of the formal UI.

Do:

- Keep Demo close to the formal app UI.
- Use mock data and React local state only.
- Show a clear Demo banner.
- Let testers/GPT inspect real interaction flows without login.

Do not:

- Build simplified CRUD pages that diverge from formal UI.
- Connect Demo to Supabase, Auth, Storage, Realtime, draft autosave, edit lock, or localStorage.
- Maintain a second unrelated UI for Demo.

## Developer Tool UX Rules

Developer tools exist for testing state transitions, not for normal user workflows.

Do:

- Keep Developer Date Tool owner-only.
- Use it to test planning, traveling, and settlement phase transitions.
- Allow it to override settlement phase date lock for testing.
- Keep it on the same safe data path as formal date changes.

Do not:

- Show Developer Date Tool in Demo by default.
- Let it bypass dirty draft guards, dangerous shortening confirmation, or transaction-backed RPC updates.
- Promote it as the main trip date editing UI.

## Editing UX Rules

Editing must feel safe.

Do:

- Preserve active form input during tab switch, app switch, refetch, session refresh, and Realtime reconnect.
- Save drafts silently.
- Close forms after successful save.
- Ask before discarding unsaved changes.
- Lock only the record being edited.

Do not:

- Reset forms because parent data refetched.
- Remount active editors unnecessarily.
- Let Realtime overwrite local editing state.
- Show conflict prompts during normal tab switching.
- Lock the whole site.

## UX Anti-Patterns

Avoid:

- ERP feeling.
- Popup hell.
- Always-visible create/edit forms where formal flow uses card actions.
- Dense mobile tables.
- Multi-step flows for tiny actions.
- Dashboard widgets that do not support travel decisions.
- Decorative animation before core usability.
- Generic SaaS layout language.
- Separate Demo UI that cannot catch formal UI regressions.
- Making mobile a shrunken desktop.

## Decision Rule

When choosing between two UX options:

1. Prefer the option that helps a traveler act quickly.
2. Prefer the option that prevents lost work.
3. Prefer the option that keeps collaboration clear.
4. Prefer the option that works on mobile first during the trip.
5. Prefer calm clarity over visual novelty.
