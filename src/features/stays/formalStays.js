export function readTripStays(client, tripId) {
  return client.from("accommodations").select("*, itinerary_stay_links(itinerary_item_id)").eq("trip_id", tripId).order("check_in_date");
}

export function saveTripStay({ client, trip, payload, editingId, meta, updateWithConflictCheck }) {
  const nextPayload = {
    trip_id: trip.id,
    name: payload.name.trim(),
    check_in_date: payload.check_in_date || null,
    check_out_date: payload.check_out_date || null,
    check_in_time: payload.check_in_time || null,
    check_out_time: payload.check_out_time || null,
    address: payload.address.trim() || null,
    map_url: payload.map_url.trim() || null,
    booking_code: payload.booking_code.trim() || null,
    payment_status: payload.payment_status || "unpaid",
    ...(payload.stay_type !== undefined && {
      stay_type: payload.stay_type,
      booking_status: payload.booking_status,
      booking_url: payload.booking_url?.trim() || null,
      amenities: payload.amenities ?? [],
      alternate_estimate_twd: payload.stay_type === "alternate" ? payload.alternate_estimate_twd ?? null : null,
    }),
    ...((payload.stay_type === "alternate" || payload.expense_id !== undefined) && {
      expense_id: payload.stay_type === "alternate" ? null : payload.expense_id || null,
    }),
    custom_notes: payload.custom_notes.trim() || null,
  };
  return editingId
    ? updateWithConflictCheck("accommodations", nextPayload, editingId, meta)
    : client.from("accommodations").insert(nextPayload).select("id").single();
}

export function deleteTripStay(client, tripId, accommodationId) {
  return client.from("accommodations").delete().eq("id", accommodationId).eq("trip_id", tripId);
}

export function swapTripStays(client, { tripId, formalId, alternateId, formalVersion, alternateVersion, keepFormalDates }) {
  return client.rpc("swap_accommodations", {
    p_trip: tripId,
    p_formal: formalId,
    p_alternate: alternateId,
    p_formal_version: formalVersion,
    p_alternate_version: alternateVersion,
    p_keep_formal_dates: keepFormalDates,
  });
}
