import { notify } from "../../lib/notifications.js";
import { supabase } from "../../lib/supabase.js";
import { deleteTripStay, saveTripStay, swapTripStays } from "./formalStays.js";

export function createStayActions({
  activeTrip,
  canEditActiveTripContent,
  loadTripData,
  rejectCrossTripSave,
  isCurrentTripContext,
  hasCurrentTripContext,
  updateWithConflictCheck,
}) {
  async function saveAccommodation(payload, editingId, meta = {}) {
    if (!activeTrip || !canEditActiveTripContent) return;
    if (!isCurrentTripContext(meta)) return rejectCrossTripSave();
    const result = await saveTripStay({
      client: supabase, trip: activeTrip, payload, editingId, meta, updateWithConflictCheck,
    });
    if (result.error) notify.error(result.error.message);
    else if (result.conflict) notify.warning("此資料在你編輯期間已被其他人更新。");
    else await loadTripData(activeTrip.id);
    return result.conflict ? { ok: false, conflict: true } : { ok: !result.error, error: result.error, id: result.data?.id };
  }

  async function deleteAccommodation(accommodationId) {
    if (!activeTrip || !canEditActiveTripContent || !hasCurrentTripContext()) return { ok: false };
    const { error } = await deleteTripStay(supabase, activeTrip.id, accommodationId);
    if (error) notify.error(error.message);
    else await loadTripData(activeTrip.id);
    return { ok: !error };
  }

  async function swapAccommodations(request) {
    if (!activeTrip || !canEditActiveTripContent) return { ok: false };
    if (!hasCurrentTripContext() || request.tripId !== activeTrip.id) return rejectCrossTripSave();
    const { data, error } = await swapTripStays(supabase, request);
    if (!hasCurrentTripContext()) return { ok: false, crossTrip: true };
    if (!error || error.code === "PT409") await loadTripData(activeTrip.id);
    if (!hasCurrentTripContext()) return { ok: false, crossTrip: true };
    return { ok: !error, id: data, error };
  }

  async function setItineraryStay(item, expectedStay, stayId, draft) {
    if (!canEditActiveTripContent || item.trip_id !== activeTrip?.id) return rejectCrossTripSave();
    const { error } = await supabase.rpc("set_itinerary_stay", {
      p_trip: activeTrip.id, p_item: item.id, p_expected_stay: expectedStay,
      p_item_version: item.updated_at, p_stay: stayId, p_new: draft,
    });
    if (!error || error.code === "PT409") await loadTripData(activeTrip.id);
    return { ok: !error, error };
  }

  return { saveAccommodation, deleteAccommodation, setItineraryStay, swapAccommodations };
}
