import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { boot, enableMetadata, expenseBackend } from "./helpers/expenseBackend.js";
import { dragLuggage, returnLuggage } from "./helpers/luggageDrag.js";
import { buildTimelineVisitDisplayOrder } from "../src/lib/timelineUntimedOrdering.js";
import { attachTimelineScheduleSortOrders, planTimelineSchedule } from "../src/lib/timelineSchedulePlanner.js";

const workspace = page => page.getByRole("region", { name: "支出工作區", includeHidden: true });
const timeline = page => page.locator(".timeline .timeline-item:visible");
const navigation = (page, name) => page.locator(".section-nav-button").getByText(name, { exact: true });
const prompt = page => page.getByRole("dialog", { name: "您有未儲存的變更" });
const scheduleCalls = fixture => fixture.db.expenseCalls.filter(call => call.name.startsWith("apply_timeline_schedule_operation"));

test("owner must confirm trip deletion and the confirmed request removes the native graph", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    await open(page, fixture, { linked: true });
    const deleteItem = page.getByRole("menuitem", { name: "刪除旅程", exact: true });
    const confirmation = page.getByRole("dialog", { name: /^刪除「.+」？$/ });
    const requests = () => fixture.db.expenseCalls.filter(call => call.name === "delete_trip_with_expenses");
    await page.getByRole("button", { name: "更多操作", exact: true }).click();
    await deleteItem.click();
    await expect(confirmation.getByRole("button", { name: "取消", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirmation).toBeHidden();
    expect(requests()).toHaveLength(0);
    await page.getByRole("button", { name: "更多操作", exact: true }).click();
    await deleteItem.click();
    expect(requests()).toHaveLength(0);
    await confirmation.getByRole("button", { name: "確認刪除", exact: true }).click();
    await expect.poll(() => fixture.db.trips.length).toBe(0);
    expect(requests()).toHaveLength(1);
    expect(requests()[0].args).toEqual({ p_trip_id: fixture.trip });
    await fixture.sql.exec("reset role");
    expect((await fixture.sql.query("select count(*)::int n from expense_stage_b.expense_items")).rows[0].n).toBe(0);
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("two Formal users see a Timeline stay created and unlinked through committed change events", async ({ page, browser }) => {
  const fixture = await expenseBackend({ timeline: true });
  const partner = await browser.newPage();
  try {
    const id = randomUUID();
    await fixture.sql.query(`insert into itinerary_items(id,trip_id,day_index,type,title,updated_at)
      values($1,$2,0,'hotel','Hotel QA','2026-01-01T00:00:00Z')`, [id, fixture.trip]);
    await fixture.syncItinerary();
    for (let number = 1; number <= 6; number += 1) {
      await fixture.sql.query(`insert into accommodations(id,trip_id,name,address)
        values($1,$2,$3,'測試地址')`, [randomUUID(), fixture.trip, `候選住宿 ${number}`]);
    }
    await fixture.syncStays();
    await boot(page, fixture.db, fixture.A, { waitForBudget: false });
    await boot(partner, fixture.db, fixture.B, { waitForBudget: false });
    await navigation(partner, "住宿資訊").click();
    await navigation(page, "行程路線").click();
    const card = page.locator(`article[data-timeline-item-id="${id}"]`);
    await card.click();
    await card.click();
    await card.getByTitle("編輯", {exact:true}).click();
    const form = page.locator(".item-form");
    await form.getByRole("button", { name: "更多設定", exact: true }).click();
    const save = form.getByRole("button", { name: "儲存", exact: true });
    const footerOffset = () => save.evaluate(async button => {
      // ResizeObserver can start the height animation after the editor panel renders.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.allSettled(button.form.getAnimations({ subtree: true })
        .filter(animation => animation.id === "timeline-height-transition")
        .map(animation => animation.finished));
      return button.getBoundingClientRect().top - button.form.getBoundingClientRect().top;
    });
    const settingsOffset = await footerOffset();
    await form.getByRole("button", { name: /^關聯住宿/ }).click();
    const choices = form.getByRole("group", { name: "選擇住宿" });
    await expect(choices.getByRole("button")).toHaveCount(6);
    await expect(choices).not.toContainText("測試地址");
    await expect(form.getByRole("textbox", { name: "搜尋住宿" })).toHaveCount(0);
    expect(await choices.evaluate(list => list.clientHeight / list.firstElementChild.offsetHeight)).toBe(4);
    const lastChoice = choices.getByRole("button").last();
    await lastChoice.click();
    await expect(lastChoice).toHaveAttribute("aria-pressed", "true");
    expect(await choices.evaluate(list => list.scrollTop)).toBeGreaterThan(0);
    await expect.poll(footerOffset).toBeCloseTo(settingsOffset, 0);
    await form.locator(".form-actions").getByRole("button", {name:"新增住宿", exact:true}).click();
    await page.getByRole("dialog").getByRole("button", {name:"儲存並關聯"}).click();
    const createdChoice = choices.getByRole("button", { name: /Hotel QA/ });
    await expect(createdChoice).toHaveAttribute("aria-pressed", "true");
    const createdStay = partner.getByRole("article", { name: "Hotel QA", exact: true });
    const stayDisclosure = createdStay.getByRole("button", { name: /^Hotel QA/ });
    await expect(stayDisclosure).toBeVisible();
    if (await stayDisclosure.getAttribute("aria-expanded") === "false") await stayDisclosure.click();
    await expect(stayDisclosure).toHaveAttribute("aria-expanded", "true");
    const reference = createdStay.locator(".stay-references").getByRole("button", {name:/Hotel QA/});
    await expect(reference).toBeVisible();
    await createdChoice.click();
    await expect(createdChoice).toHaveAttribute("aria-pressed", "false");
    await expect(reference).toHaveCount(0);
    await expect(createdStay).toBeVisible();
  } finally {
    await partner.close();
    await page.close();
    await fixture.close();
  }
});

test("Formal accommodation swap confirms dates and refreshes both users after one SQL write", async ({ page, browser }) => {
  const fixture = await expenseBackend({ timeline: true });
  const partner = await browser.newPage();
  try {
    const formal = randomUUID(), alternate = randomUUID();
    await fixture.sql.query(`insert into public.accommodations
      (id,trip_id,name,stay_type,check_in_date,check_out_date,check_in_time,check_out_time,alternate_estimate_twd)
      values($1,$3,'Station QA','formal','2090-04-05','2090-04-07','15:00','11:00',null),
      ($2,$3,'River QA','alternate','2090-04-06','2090-04-08','15:00','11:00',2600)`, [formal, alternate, fixture.trip]);
    await fixture.syncStays();
    await boot(page, fixture.db, fixture.A, { waitForBudget: false });
    await boot(partner, fixture.db, fixture.B, { waitForBudget: false });
    await navigation(page, "住宿資訊").click();
    await navigation(partner, "住宿資訊").click();
    const station = page.getByRole("article", { name: "Station QA" });
    const river = page.getByRole("article", { name: "River QA" });
    const partnerRiver = partner.getByRole("article", { name: "River QA" });
    await expect(river).toContainText("2,600");
    const dialog = page.getByRole("dialog", { name: "切換住宿", exact: true });
    async function chooseAlternate() {
      await station.getByRole("button", { name: "切換住宿" }).click();
      await dialog.getByRole("radio", { name: /River QA/ }).check();
    }
    await chooseAlternate();
    await expect(dialog.getByRole("radio", { name: "使用備選日期" })).toBeChecked();
    await expect(dialog).toContainText("04/05");
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    const swaps = () => fixture.db.expenseCalls.filter(call => call.name === "swap_accommodations");
    expect(swaps()).toHaveLength(0);
    await chooseAlternate();
    await dialog.getByRole("radio", { name: "沿用原預定住宿日期" }).check();
    await dialog.getByRole("button", { name: "確認切換", exact: true }).click();
    await expect(river).toBeFocused();
    await expect(river.locator(".stay-check-in-value")).toContainText("04/05");
    await expect(partnerRiver.locator(".stay-disclosure")).toBeVisible();
    await expect(partner.getByRole("region", { name: "備選住宿" }).getByRole("article", { name: "Station QA" })).toBeVisible();
    expect(swaps()).toHaveLength(1);
    expect(swaps()[0].args).toMatchObject({
      p_trip: fixture.trip, p_formal: formal, p_alternate: alternate, p_keep_formal_dates: true,
    });
  } finally {
    await partner.close();
    await page.close();
    await fixture.close();
  }
});

async function open(page, fixture, { linked = false } = {}) {
  const first = randomUUID();
  await fixture.sql.query(`insert into public.itinerary_items(id,trip_id,day_index,sort_order,type,title,start_time,end_time)
    values($1,$2,0,0,'attraction','Morning QA','09:00','10:00'),
    (gen_random_uuid(),$2,0,1,'attraction','Lunch QA','10:00','11:00'),
    (gen_random_uuid(),$2,0,2,'attraction','Untimed QA',null,null)`, [first, fixture.trip]);
  if (linked) {
    const expense = randomUUID();
    await fixture.sql.query("insert into expense_stage_b.expense_items(id,trip_id,title,payment_state) values($1,$2,'Linked QA','unpaid')", [expense, fixture.trip]);
    await fixture.sql.query("insert into expense_stage_b.expense_itinerary_links values($1,$2,$3)", [expense, fixture.trip, first]);
  }
  await fixture.syncItinerary();
  await enableMetadata(page);
  await boot(page, fixture.db, fixture.A);
  await expect(workspace(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "更新匯率" })).toBeVisible();
}

async function drag(page, source) {
  const handle = timeline(page).filter({ hasText: source }).locator('[data-drag-handle="true"]');
  const targetCard = timeline(page).filter({ hasText: "Lunch QA" });
  const target = await targetCard.getAttribute("data-timeline-item-id");
  const over = page.locator('[id^="DndLiveRegion"]').filter({ hasText: `droppable area ${target}` });
  await expect(handle).toBeVisible();
  const from = await handle.boundingBox();
  const to = await targetCard.boundingBox();
  const x = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endY = to.y + to.height / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x, startY + Math.sign(endY - startY) * 8);
  await expect(page.locator(".timeline-drag-overlay-card")).toBeVisible();
  await page.mouse.move(x, endY, { steps: 8 });
  await expect(over).toHaveCount(1);
  await page.mouse.up();
}

function expectReorderWireArgs(fixture, items, orderedVisitIds, { slotItemIds = null, packageSourceItemIds = null } = {}) {
  const expectedVisitIds = buildTimelineVisitDisplayOrder(items).map(item => item.id);
  const operation = { orderedVisitIds, type: "reorder" };
  const plan = attachTimelineScheduleSortOrders({
    items,
    plan: planTimelineSchedule({ items, operation, orderedVisitIds: expectedVisitIds }),
  });
  expect(scheduleCalls(fixture)[0].args).toStrictEqual({
    confirmed_major_effect: null,
    expected_visit_ids: expectedVisitIds,
    item_updated_at_baselines: Object.fromEntries(items.map(item => [item.id, item.updated_at])),
    operation_intent: operation,
    package_source_item_ids: packageSourceItemIds,
    preview_result: plan,
    slot_item_ids: slotItemIds,
    target_day_index: 0,
    target_item_id: null,
    target_payload: null,
    target_trip_id: fixture.trip,
  });
}

for (const { title, order } of [
  { title: "Morning QA", order: ["Lunch QA", "Morning QA", "Untimed QA"] },
  { title: "Untimed QA", order: ["Morning QA", "Untimed QA", "Lunch QA"] },
]) {
  test(`clean hidden expense guards allow ${title} drag to persist through the real schedule RPC`, async ({ page }) => {
    const fixture = await expenseBackend({ timeline: true });
    try {
      await open(page, fixture);
      const before = fixture.db.rows.itinerary_items;
      await navigation(page, "行程路線").click();
      await expect(workspace(page)).toBeHidden();
      await expect(workspace(page)).toBeAttached();
      await expect(page.locator(".bw-restored-rates")).toBeAttached();
      await drag(page, title);
      for (const [index, name] of order.entries()) await expect(timeline(page).nth(index)).toContainText(name);
      expect(scheduleCalls(fixture)).toHaveLength(1);
      if (title === "Untimed QA") {
        expect(scheduleCalls(fixture)[0].name).toBe("apply_timeline_schedule_operation_link_safe");
        expectReorderWireArgs(fixture, before, order.map(name => before.find(item => item.title === name).id));
      }
      const { rows } = await fixture.sql.query("select * from public.itinerary_items where trip_id=$1 and day_index=0", [fixture.trip]);
      expect(buildTimelineVisitDisplayOrder(rows).map(row => row.title)).toEqual(order);
      await page.reload();
      await expect(workspace(page)).toBeVisible();
      await navigation(page, "行程路線").click();
      for (const [index, name] of order.entries()) await expect(timeline(page).nth(index)).toContainText(name);
      expect(scheduleCalls(fixture)).toHaveLength(1);
      expect(page.qaErrors).toEqual([]);
    } finally {
      await page.close();
      await fixture.close();
    }
  });
}

test("Formal transport creates without optional fields and saves edits on the same pair", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    const from = randomUUID(), to = randomUUID();
    await fixture.sql.query(`insert into public.itinerary_items(id,trip_id,day_index,sort_order,type,title,start_time,end_time)
      values($1,$3,0,10,'attraction','Station QA','09:00','09:30'),
      ($2,$3,0,20,'attraction','Museum QA','10:00','11:00')`, [from, to, fixture.trip]);
    await fixture.syncItinerary();
    await boot(page, fixture.db, fixture.A, { waitForBudget: false });
    await navigation(page, "行程路線").click();

    const form = page.locator(".transport-editor-inline");
    const details = form.getByRole("button", { name: "名稱與備註", exact: true });
    const duration = form.getByRole("textbox", { name: "交通時間", exact: true });
    const save = form.getByRole("button", { name: "儲存", exact: true });
    const transportRows = async () => (await fixture.sql.query(`select id,from_item_id,to_item_id,transport_category,
      transport_duration_minutes,transport_name,transport_note from public.itinerary_items
      where trip_id=$1 and item_type='transport'`, [fixture.trip])).rows;

    await page.getByRole("button", { name: "新增交通資訊", exact: true }).first().click();
    await expect(details).toHaveAttribute("aria-expanded", "false");
    await save.click();
    await expect(form).toBeVisible();
    expect(await transportRows()).toEqual([]);
    await duration.fill("12");
    await save.click();
    await expect(form).toBeHidden();
    const [created] = await transportRows();
    expect(created).toMatchObject({ from_item_id: from, to_item_id: to, transport_duration_minutes: 12 });
    expect(created.transport_name || "").toBe("");
    expect(created.transport_note || "").toBe("");

    const card = page.locator(".timeline .transport-card");
    await card.click();
    await card.getByTitle("編輯").click();
    await details.click();
    await form.getByRole("textbox", { name: "交通名稱", exact: true }).fill("Local express");
    await form.getByRole("textbox", { name: "備註", exact: true }).fill("First line\nSecond line");
    await duration.fill("17");
    await details.click();
    await save.click();
    await expect(form).toBeHidden();
    expect(await transportRows()).toEqual([{
      ...created, transport_duration_minutes: 17, transport_name: "Local express", transport_note: "First line\nSecond line",
    }]);
    await page.reload();
    await navigation(page, "行程路線").click();
    await expect(card).toContainText("Local express");
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("timed swap persists and the native expense follows its original destination", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    await open(page, fixture, { linked: true });
    const before = fixture.db.rows.itinerary_items;
    const [morning, lunch, untimed] = buildTimelineVisitDisplayOrder(before);
    await navigation(page, "行程路線").click();
    await drag(page, "Morning QA");
    await expect(timeline(page).first()).toContainText("Lunch QA");
    expect(scheduleCalls(fixture).map(call => call.name)).toEqual(["apply_timeline_schedule_operation_link_safe"]);
    expectReorderWireArgs(fixture, before, [lunch.id, morning.id, untimed.id], {
      slotItemIds: [morning.id, lunch.id],
      packageSourceItemIds: [lunch.id, morning.id],
    });
    await page.reload();
    await expect(workspace(page)).toBeVisible();
    await navigation(page, "行程路線").click();
    await expect(timeline(page).first()).toContainText("Lunch QA");
    const graph = await fixture.snapshot();
    expect(graph.links).toHaveLength(1);
    expect(graph.itineraryItems.find(item => item.id === graph.links[0].itinerary_item_id).title).toBe("Morning QA");
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("Formal visit editor confirms discard and submits normalized fields to the schedule RPC", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    await open(page, fixture);
    const lunch = fixture.db.rows.itinerary_items.find(item => item.title === "Lunch QA");
    await navigation(page, "行程路線").click();
    const card = timeline(page).filter({ hasText: "Lunch QA" });
    await card.click();
    await card.getByTitle("編輯").click();
    const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
    const discardPrompt = page.getByRole("dialog", { name: "放棄尚未儲存的變更？", exact: true });
    const cancelEdit = form.getByRole("button", { name: "取消", exact: true });
    await form.locator('input[name="location_name"]').fill("Draft to discard");
    await cancelEdit.click();
    await discardPrompt.getByRole("button", { name: "取消", exact: true }).click();
    await expect(form.locator('input[name="location_name"]')).toHaveValue("Draft to discard");
    await cancelEdit.click();
    await discardPrompt.getByRole("button", { name: "放棄變更", exact: true }).click();
    await expect(form).toBeHidden();
    expect(scheduleCalls(fixture)).toHaveLength(0);
    await card.getByTitle("編輯").click();
    await form.locator('input[name="location_name"]').fill("  Updated Lunch QA  ");
    const time = form.locator('.timeline-segmented-time-field[data-name="start_time"]');
    await time.locator(".timeline-time-menu-toggle").click();
    await time.getByRole("option", { name: "10:05", exact: true }).click();
    await form.getByRole("button", { name: "儲存", exact: true }).click();

    await expect(form).toHaveCount(0);
    const [call] = scheduleCalls(fixture);
    expect(scheduleCalls(fixture)).toHaveLength(1);
    expect(call.name).toBe("apply_timeline_schedule_operation_link_safe");
    expect(call.args.target_item_id).toBe(lunch.id);
    expect(call.args.target_payload).toMatchObject({
      title: "Updated Lunch QA",
      location: "Updated Lunch QA",
      location_name: "Updated Lunch QA",
      start_time: "10:05",
      end_time: "11:05",
      latitude: null,
      longitude: null,
      map_url: null,
      cost: 0,
    });
    const alternativeDraftKeys = ["alternative_deleted", "alternative_draft", "alternative_id", "alternative_map_url_baseline"];
    expect(Object.keys(call.args.target_payload).filter(key => alternativeDraftKeys.includes(key))).toEqual([]);
    await expect(timeline(page).filter({ hasText: "Updated Lunch QA" })).toBeVisible();
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("schedule refusal or uncertain response never triggers a second write endpoint", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  const request = fixture.db.request.bind(fixture.db);
  const writes = [];
  let response = { error: { code: "PGRST202" } };
  fixture.db.request = async call => {
    if (/^(apply_timeline_schedule_operation|reorder_itinerary_|swap_itinerary_)/.test(call.name || "")) {
      writes.push(call.name);
      return response;
    }
    if (call.table === "itinerary_items" && (call.patch || call.deleting)) writes.push(call.table);
    return request(call);
  };
  try {
    await open(page, fixture, { linked: true });
    const before = await fixture.snapshot();
    await navigation(page, "行程路線").click();
    await drag(page, "Morning QA");
    await expect(page.getByText("行程排程服務尚未更新，請稍後重新整理。", { exact: true })).toBeVisible();
    expect(writes).toEqual(["apply_timeline_schedule_operation_link_safe"]);
    await expect(timeline(page).first()).toContainText("Morning QA");

    response = { error: { message: "Failed to fetch" } };
    await drag(page, "Morning QA");
    const notice = page.locator(".timeline-day-column.active").getByRole("alert");
    await expect(notice).toContainText("Failed to fetch");
    await expect(timeline(page).first()).toContainText("Morning QA");
    expect(writes).toEqual(Array(2).fill("apply_timeline_schedule_operation_link_safe"));

    const [morning, lunch, untimed] = buildTimelineVisitDisplayOrder(fixture.db.rows.itinerary_items);
    response = {
      data: {
        ok: false,
        status: "repreview_required",
        preview: { ok: true, orderedVisitIds: [lunch.id, morning.id, untimed.id] },
      },
      error: null,
    };
    const itineraryReads = () => fixture.db.reads.filter(read => read.table === "itinerary_items").length;
    const readsBeforeRepreview = itineraryReads();
    await drag(page, "Morning QA");
    await expect(notice).toContainText("此日行程已由其他成員更新，請重新載入最新資料後再試。");
    expect(itineraryReads()).toBeGreaterThan(readsBeforeRepreview);
    await expect(timeline(page).first()).toContainText("Morning QA");
    expect(writes).toEqual(Array(3).fill("apply_timeline_schedule_operation_link_safe"));
    const after = await fixture.snapshot();
    expect(after.itineraryItems).toEqual(before.itineraryItems);
    expect(after.links).toEqual(before.links);
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("an unresolved budget snapshot does not stall Timeline loading or editing", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  let settleBudget, started = 0;
  const pending = new Promise(resolve => { settleBudget = resolve; });
  try {
    await open(page, fixture);
    const request = fixture.db.request.bind(fixture.db);
    fixture.db.request = async call => {
      if (call.name === "read_expense_snapshot") {
        started++;
        return pending;
      }
      return request(call);
    };
    await page.reload();
    await expect.poll(() => started).toBeGreaterThan(0);
    await navigation(page, "行程路線").click();
    await expect(timeline(page)).toHaveCount(3);
    await page.getByRole("button", { name: "新增行程", exact: true }).click();
    await expect(page.locator(".form-mode-label")).toHaveText("新增行程");
    settleBudget({ error: { code: "42501", message: "Injected snapshot refusal" } });
    await expect(timeline(page)).toHaveCount(3);
    expect(page.qaErrors).toEqual([]);
  } finally {
    settleBudget({ error: { code: "42501", message: "Fixture closed" } });
    await page.close();
    await fixture.close();
  }
});

test("a dirty unnamed expense survives cancelled cross-page handoff and can be discarded", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    await open(page, fixture);
    await page.getByRole("button", { name: "新增項目", exact: true }).click();
    const amount = page.getByRole("spinbutton", { name: "總額", exact: true });
    await amount.fill("123");
    await navigation(page, "行程路線").click();
    await prompt(page).getByRole("button", { name: "繼續編輯" }).click();
    await expect(amount).toHaveValue("123");
    await navigation(page, "行程路線").click();
    await prompt(page).getByRole("button", { name: "不儲存" }).click();
    await expect(timeline(page)).toHaveCount(3);
    await expect(timeline(page).locator('[data-drag-handle="true"]')).toHaveCount(3);
    expect((await fixture.snapshot()).items).toEqual([]);
    expect(fixture.db.expenseCalls.filter(call => call.name.startsWith("create_"))).toHaveLength(0);
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("in-flight and unknown expense creation block navigation and retry one request identity", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  let allowReceipt;
  const held = new Promise(resolve => { allowReceipt = resolve; });
  let started = 0;
  let loseReceipt = true;
  const request = fixture.db.request.bind(fixture.db);
  fixture.db.request = async call => {
    if (call.name !== "create_named_expense_item") return request(call);
    started++;
    await held;
    fixture.db.dropAck = loseReceipt;
    return request(call);
  };
  try {
    await open(page, fixture);
    await page.getByRole("button", { name: "新增項目", exact: true }).click();
    await page.getByRole("textbox", { name: "項目名稱", exact: true }).fill("Pending navigation QA");
    await navigation(page, "行程路線").click();
    await expect.poll(() => started).toBe(1);
    await expect(workspace(page)).toBeVisible();
    expect(scheduleCalls(fixture)).toHaveLength(0);
    allowReceipt();
    await expect(prompt(page)).toBeVisible();
    await prompt(page).getByRole("button", { name: "不儲存" }).click();
    await expect(workspace(page)).toBeVisible();
    await expect(page.getByRole("status", { name: "儲存狀態" })).toHaveText("儲存結果待確認");
    loseReceipt = false;
    await navigation(page, "行程路線").click();
    await expect(timeline(page)).toHaveCount(3);
    const calls = fixture.db.expenseCalls.filter(call => call.name === "create_named_expense_item");
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(new Set(calls.map(call => call.args.p_request_id)).size).toBe(1);
    expect((await fixture.snapshot()).items.map(item => item.title)).toEqual(["Pending navigation QA"]);
    expect(page.qaErrors).toEqual([]);
  } finally {
    allowReceipt();
    await page.close();
    await fixture.close();
  }
});

test("failed clean expense lease release does not prevent unrelated editors from opening", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  let releaseAttempts = 0;
  const request = fixture.db.request.bind(fixture.db);
  fixture.db.request = async call => {
    if (call.name === "expense_group_lease" && call.args.p_action === "release") {
      releaseAttempts++;
      return { error: { code: "P0001", message: "Injected clean release refusal" } };
    }
    return request(call);
  };
  try {
    await open(page, fixture, { linked: true });
    await page.getByRole("button", { name: "Linked QA", exact: true }).click();
    await page.getByRole("tab", { name: "編輯項目", exact: true }).click();
    const title = page.getByRole("textbox", { name: "項目名稱", exact: true });
    await title.focus();
    await expect(title).toBeEditable();
    await navigation(page, "行程路線").click();
    await expect.poll(() => releaseAttempts).toBeGreaterThan(0);
    const morning = timeline(page).filter({ hasText: "Morning QA" });
    await morning.click();
    await morning.getByRole("button", { name: "編輯", exact: true }).click();
    await expect(page.locator(".form-mode-label")).toHaveText("編輯行程");
    await navigation(page, "住宿資訊").click();
    await page.locator(".stay-toolbar").getByRole("button", { name: "新增住宿", exact: true }).click();
    const accommodationDialog = page.getByRole("dialog", { name: "新增住宿" });
    await expect(accommodationDialog.getByLabel("住宿名稱")).toBeVisible();
    await accommodationDialog.getByRole("button", { name: "取消", exact: true }).click();
    await expect(accommodationDialog).toHaveCount(0);
    await navigation(page, "待辦指南").click();
    await page.getByRole("button", { name: "新增待辦", exact: true }).click();
    await expect(page.locator(".todo-panel form").getByLabel("標題")).toBeVisible();
    await page.getByRole("button", { name: "新增指南", exact: true }).click();
    await expect(page.locator(".guide-panel form").getByLabel("標題")).toBeVisible();
    await navigation(page, "行李清單").click();
    await expect(page.getByLabel("個人行李名稱", { exact: true })).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
    expect(fixture.db.expenseCalls.filter(call => call.name === "mutate_expense_group")).toHaveLength(0);
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("dirty guard applies to the departing trip and does not leak to the next trip", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    const other = { ...fixture.db.trips[0], id: randomUUID(), title: "Other QA" };
    fixture.db.trips.push(other);
    fixture.db.members.push({ ...fixture.db.members[0], id: randomUUID(), trip_id: other.id });
    await fixture.sql.query(`insert into public.trips(id,title,name,destination,owner_id,start_date,end_date,budget_exchange_rates)
      values($1,'Other QA','Other QA','Japan',$2,$3,$4,$5)`,
      [other.id, fixture.A, other.start_date, other.end_date, other.budget_exchange_rates]);
    await fixture.sql.query(`insert into public.trip_members(trip_id,user_id,role,status) values($1,$2,'owner','approved')
      on conflict (trip_id,user_id) do nothing`, [other.id, fixture.A]);
    await open(page, fixture);
    await page.getByRole("button", { name: "新增項目", exact: true }).click();
    const amount = page.getByRole("spinbutton", { name: "總額", exact: true });
    await amount.fill("456");
    await page.getByRole("button", { name: "Other QA", exact: true }).click();
    await prompt(page).getByRole("button", { name: "繼續編輯" }).click();
    await expect(amount).toHaveValue("456");
    await page.getByRole("button", { name: "Other QA", exact: true }).click();
    await prompt(page).getByRole("button", { name: "不儲存" }).click();
    await expect(page.getByRole("button", { name: "Other QA，目前旅程", exact: true })).toBeVisible();
    await expect(amount).toHaveCount(0);
    await page.getByRole("button", { name: "新增項目", exact: true }).click();
    await expect(amount).toHaveValue("");
    expect(fixture.db.expenseCalls.filter(call => call.name.startsWith("create_"))).toHaveLength(0);
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});

test("clean hidden expense guards allow personal-to-shared luggage assignment and return", async ({ page }) => {
  const fixture = await expenseBackend({ timeline: true });
  try {
    await fixture.sql.query("select set_config('request.jwt.claim.sub',$1,false)", [fixture.A]);
    await fixture.sql.query(`insert into public.luggage_items(trip_id,owner_id,title,category,notes)
      values($1,$2,'Adapter QA','電子用品','keep notes'),($1,$2,'Raincoat QA','衣物','')`, [fixture.trip, fixture.A]);
    await fixture.syncLuggage();
    await open(page, fixture);
    await navigation(page, "行李清單").click();
    await expect(workspace(page)).toBeAttached();
    await dragLuggage(page, "Adapter QA", fixture.B, "personal");
    const shared = page.locator(`#lb-shared [data-member-id="${fixture.B}"]`);
    await expect(shared.getByRole("button", { name: "編輯：Adapter QA", exact: true })).toBeVisible();
    expect(fixture.db.rows.shared_luggage_items).toEqual([
      expect.objectContaining({ title: "Adapter QA", assigned_to: fixture.B, notes: "keep notes" }),
    ]);
    await returnLuggage(page, "Adapter QA", "衣物");
    await expect(page.locator("#lb-personal").getByRole("button", { name: "編輯：Adapter QA", exact: true })).toBeVisible();
    expect(fixture.db.rows.shared_luggage_items).toEqual([]);
    expect(fixture.db.rows.luggage_items.find(item => item.title === "Adapter QA")).toMatchObject({
      owner_id: fixture.A, category: "衣物", notes: "keep notes",
    });
    expect(fixture.db.expenseCalls.filter(call => call.name === "assign_luggage_item" || call.name === "privatize_luggage_item")).toHaveLength(2);
    expect(page.qaErrors).toEqual([]);
  } finally {
    await page.close();
    await fixture.close();
  }
});
