import assert from "node:assert/strict";
import test from "node:test";
import { saveTripStay, swapTripStays } from "../src/features/stays/formalStays.js";

const trip = { id: "trip-a", start_date: "2030-02-01" };
const payload = {
  name: " Hotel ", address: " ", map_url: "", booking_code: " A1 ", custom_notes: "",
};

test("new stays preserve blank dates and store a selected expense link", () => {
  const client = {
    from(table) {
      assert.equal(table, "accommodations");
      return { insert: row => ({ select: () => ({ single: () => row }) }) };
    },
  };
  assert.deepEqual(saveTripStay({ client, trip, payload: { ...payload, expense_id: "expense-a" } }), {
    trip_id: trip.id, name: "Hotel", check_in_date: null, check_out_date: null,
    check_in_time: null, check_out_time: null, address: null, map_url: null, booking_code: "A1",
    payment_status: "unpaid", expense_id: "expense-a", custom_notes: null,
  });
});

test("editing forwards the conflict baseline and leaves legacy expense links untouched", () => {
  const meta = { tripId: trip.id, baseUpdatedAt: "original" };
  const conflict = { conflict: true };
  const result = saveTripStay({
    trip, payload: { ...payload, check_in_date: "2030-02-07", check_out_date: "2030-02-09" },
    editingId: "stay-a", meta,
    updateWithConflictCheck(table, row, id, baseline) {
      assert.equal(table, "accommodations");
      assert.equal(id, "stay-a");
      assert.equal(baseline, meta);
      assert.equal(row.check_out_date, "2030-02-09");
      assert.equal(Object.hasOwn(row, "expense_id"), false);
      return conflict;
    },
  });
  assert.equal(result, conflict);
});

test("clearing a link updates only the selected accommodation through its conflict check", () => {
  const meta = { tripId: trip.id, baseUpdatedAt: "original" };
  saveTripStay({
    trip, payload: { ...payload, expense_id: "" }, editingId: "stay-a", meta,
    updateWithConflictCheck(table, row, id, baseline) {
      assert.equal(table, "accommodations");
      assert.equal(id, "stay-a");
      assert.equal(row.expense_id, null);
      assert.equal(baseline, meta);
    },
  });
});

test("alternate stays persist booking data and quotes without a native expense link", () => {
  const row = saveTripStay({
    trip,
    payload: {
      ...payload, stay_type: "alternate", booking_status: "booked", booking_url: " https://example.com/stay ",
      amenities: ["Wi-Fi", "接駁"], alternate_estimate_twd: 3200, expense_id: "old-expense",
    },
    editingId: "stay-a",
    updateWithConflictCheck: (_table, data) => data,
  });
  assert.equal(row.stay_type, "alternate");
  assert.equal(row.booking_status, "booked");
  assert.equal(row.payment_status, "unpaid");
  assert.equal(row.booking_url, "https://example.com/stay");
  assert.deepEqual(row.amenities, ["Wi-Fi", "接駁"]);
  assert.equal(row.alternate_estimate_twd, 3200);
  assert.equal(row.expense_id, null);
});

test("swapping stays sends both versions and the selected date policy to one RPC", () => {
  const args = swapTripStays({ rpc(name, payload) {
    assert.equal(name, "swap_accommodations");
    return payload;
  } }, {
    tripId: trip.id, formalId: "stay-a", alternateId: "stay-b",
    formalVersion: "formal-version", alternateVersion: "alternate-version", keepFormalDates: true,
  });
  assert.deepEqual(args, {
    p_trip: trip.id, p_formal: "stay-a", p_alternate: "stay-b",
    p_formal_version: "formal-version", p_alternate_version: "alternate-version", p_keep_formal_dates: true,
  });
});
