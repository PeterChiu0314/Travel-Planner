import { isDateBefore } from "../../lib/tripDateUi.js";

export const stayTypes = { formal: "預定住宿", alternate: "備選住宿" };
export const bookingStatuses = { unbooked: "尚未預訂", booked: "已預訂" };
export const defaultStayTimes = { check_in_time: "15:00", check_out_time: "11:00" };

export function stayDateErrors(stay, tripStartDate, tripEndDate) {
  const outsideTrip = date => isDateBefore(date, tripStartDate) || isDateBefore(tripEndDate, date);
  return {
    checkInDateError: outsideTrip(stay.check_in_date) ? "入住日期須在旅程日期內。" : "",
    checkOutDateError: outsideTrip(stay.check_out_date) ? "退房日期須在旅程日期內。"
      : isDateBefore(stay.check_out_date, stay.check_in_date) ? "退房日期不得早於入住日期。" : "",
  };
}

export function linkedStay(stays, itemId) {
  return stays.find(stay => stay.itinerary_stay_links?.some(link => link.itinerary_item_id === itemId));
}

export function isScheduledStay(stay) {
  return Boolean(stay && stay.stay_type !== "alternate");
}

export function stayNightCount({ check_in_date: arrival, check_out_date: departure }) {
  if (!arrival || !departure) return null;
  const nights = (Date.parse(departure) - Date.parse(arrival)) / 86400000;
  return Number.isFinite(nights) && nights >= 0 ? nights : null;
}

export function stayDateLabel(stay) {
  const { check_in_date: arrival, check_out_date: departure } = stay;
  const nights = stayNightCount(stay);
  if (arrival && departure) {
    return `${arrival} → ${departure}${nights === null ? "" : ` · ${nights} 晚`}`;
  }
  if (arrival) return `${arrival} 入住`;
  if (departure) return `${departure} 退房`;
  return "日期待定";
}

const normalize = text => (text || "").trim().toLocaleLowerCase();

export function stayMatchScore(stay, item, date) {
  const place = normalize(item.location_name || item.title);
  const name = normalize(stay.name);
  const matchesName = place && name && (place.includes(name) || name.includes(place));
  const matchesDate = date && (date === stay.check_in_date || date === stay.check_out_date ||
    (stay.check_in_date && stay.check_out_date && stay.check_in_date < date && date < stay.check_out_date));
  return Number(Boolean(matchesName)) + Number(Boolean(matchesDate));
}

export function rankedStays(stays, item, date, search) {
  return stays.filter(stay => normalize([stay.name, stay.address].join(" ")).includes(normalize(search)))
    .sort((a, b) => stayMatchScore(b, item, date) - stayMatchScore(a, item, date));
}
