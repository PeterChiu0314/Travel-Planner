import { dateToInputValue } from "../../lib/displayFormat.js";
import { tripDays } from "../../lib/timelineTime.js";

// Local preview fixtures only. The Formal container continues to own persisted data.
export function createDemoStays(trip, { showDayBoardExamples = false } = {}) {
  const days = tripDays(trip);
  const moveDay = days[2];
  const moveDate = moveDay ? dateToInputValue(moveDay) : trip.end_date;
  return [
    { id: "demo-stay-1", itinerary_stay_links: [
      ...(showDayBoardExamples ? [{ itinerary_item_id: "3e18b6cf-93df-4132-ad9d-b70870080f31" }] : []),
      { itinerary_item_id: "c0624f5f-2a47-4187-94ce-358d05f7c1b3" },
      { itinerary_item_id: "a633aa05-d1e7-4027-a046-5674108c6040" },
      { itinerary_item_id: "3e62a2fc-244b-4774-8b9d-f0f45cf32ac5" },
      { itinerary_item_id: "612dacb6-4d57-41c6-8272-b66ed1433315" },
    ], name: "京都車站旅館", stay_type: "formal", booking_status: "booked", amenities: ["含早餐", "行李寄放", "Wi-Fi"], check_in_date: trip.start_date, check_out_date: moveDate, check_in_time: "15:00", check_out_time: "11:00", booking_code: "DEMO-KYOTO", payment_status: "paid", address: "京都車站周邊（預覽範例）", map_url: "https://www.google.com/maps/search/?api=1&query=Kyoto+Station", custom_notes: "入住時出示護照與訂房確認信。\n可先寄放行李，再開始第一天行程。" },
    { id: "demo-stay-2", name: "近江八幡湖畔旅宿", stay_type: "formal", booking_status: "unbooked", check_in_date: moveDate, check_out_date: trip.end_date, check_in_time: "16:00", check_out_time: "10:00", booking_code: "", payment_status: "unpaid", address: "滋賀縣近江八幡市", custom_notes: "" },
    {
      id: "demo-stay-alternate", name: "京都河畔旅店", stay_type: "alternate", booking_status: "booked",
      alternate_estimate_twd: 16800,
      check_in_date: days[1] ? dateToInputValue(days[1]) : null,
      check_out_date: days[3] ? dateToInputValue(days[3]) : null,
      check_in_time: "15:00", check_out_time: "11:00", address: "京都市下京區木屋町通",
      booking_code: "AB123", booking_url: "https://example.com/stay", payment_status: "unpaid",
      amenities: ["含早餐", "行李寄放", "Wi-Fi"], custom_notes: "晚到請先聯絡旅館。",
    },
  ];
}

export function createDemoTodos(trip) {
  return [
    { id: "demo-todo-1", title: "申請旅遊保險", description: "比較方案並確認保障期間涵蓋整趟旅程。", due_date: trip.start_date, assignee_id: "demo-peter", guide_id: "", completed: false },
    { id: "demo-todo-2", title: "確認車站轉乘方式", description: "查好出口與集合地點，抵達後可以直接出發。", due_date: trip.start_date, assignee_id: "demo-a", guide_id: "demo-guide-1", completed: false },
    { id: "demo-todo-3", title: "整理入住資料", description: "備妥訂房確認信與入住時間。", due_date: "", assignee_id: "demo-peter", guide_id: "", completed: true },
  ];
}

export function createDemoGuides() {
  return [
    { id: "demo-guide-1", title: "京都車站資訊", description: "先確認站內動線、交通轉乘與集合位置。", url: "https://www.kyoto-station-building.co.jp/" },
    { id: "demo-guide-2", title: "出發前確認事項", description: "將入境文件、保險資訊及重要聯絡方式放在一起，並預先保存離線副本。", url: "" },
  ];
}
