import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { backend, boot } from "./helpers/formalBudgetMock.js";
import { dragLuggage } from "./helpers/luggageDrag.js";

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-22T12:00:00+08:00") });
});
const navigate = (page, name) => page.getByRole("navigation", { name: "Demo 導覽", exact: true }).getByRole("button", { name, exact: true }).click();
const stayCard = (page, name) => page.getByRole("article", { name, exact: true });
const stayToggle = (card) => card.locator(".stay-disclosure");
async function openStaySettings(form) {
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await form.getByRole("button", { name: /^關聯住宿/ }).click();
}
async function chooseStayExpense(page, name) {
  await page.getByRole("combobox", { name: "關聯支出", exact: true }).click();
  await page.getByRole("listbox", { name: "關聯支出選項" }).getByRole("option", { name, exact: true }).click();
}

test("company budget workspace remains authoritative alongside all four enabled pages", async ({ page }) => {
  await page.goto("/demo/budget");
  await expect(page.getByRole("table", { name: "預算明細", exact: true })).toBeVisible();
  await expect(page.locator(".bw-row")).toHaveCount(32);
  await expect(page.getByLabel("旅程費用摘要")).toContainText("174,851");
  for (const name of ["住宿資訊", "待辦指南", "行李清單", "分帳結算"]) {
    await expect(page.getByRole("navigation", { name: "Demo 導覽", exact: true }).getByRole("button", { name, exact: true })).toBeEnabled();
  }
  if (process.env.WORKSPACE_QA_DIR) {
    mkdirSync(process.env.WORKSPACE_QA_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.WORKSPACE_QA_DIR, "budget-desktop.png") });
  }
});

test("Timeline quick create preserves empty dates and opens both referenced records", async ({ page }) => {
  await page.setViewportSize({ width: 1131, height: 909 });
  const stayName = "京都車站前天然溫泉附早餐與接駁服務的測試旅館";
  await page.goto("/demo/timeline");
  const hotel = page.locator('article.timeline-item[data-timing="untimed"]').filter({ has: page.getByRole("heading", { name: "京都山科山樂酒店", exact: true }) });
  await hotel.click();
  await hotel.click();
  await hotel.getByTitle("編輯", { exact: true }).click();
  await openStaySettings(page.locator(".item-form"));
  await page.locator(".item-form").getByRole("button", { name: "新增住宿", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("住宿名稱", { exact: false })).toHaveValue("京都山科山樂酒店");
  await dialog.getByLabel("住宿名稱", { exact: false }).fill(stayName);
  const checkIn = dialog.getByRole("button", { name: "選擇入住日期", exact: true });
  const checkOut = dialog.getByRole("button", { name: "選擇退房日期", exact: true });
  const checkInCalendar = dialog.getByRole("group", { name: "入住日期月曆" });
  const checkOutCalendar = dialog.getByRole("group", { name: "退房日期月曆" });
  await expect(checkIn).toHaveText("日期待定");
  await expect(checkOut).toHaveText("日期待定");
  await checkIn.click();
  await expect(checkInCalendar.getByRole("button", { name: "2027年4月4日", exact: true })).toBeDisabled();
  await expect(checkInCalendar.getByRole("button", { name: "2027年4月11日", exact: true })).toBeDisabled();
  await checkInCalendar.getByRole("button", { name: "2027年4月6日", exact: true }).click();
  await checkOut.click();
  await expect(checkOutCalendar.getByRole("button", { name: "2027年4月5日", exact: true })).toBeDisabled();
  await expect(checkOutCalendar.getByRole("button", { name: "2027年4月6日", exact: true })).toBeEnabled();
  await checkOutCalendar.getByRole("button", { name: "2027年4月8日", exact: true }).click();
  await expect(dialog.getByRole("status", { name: "住宿晚數" })).toHaveText("共 2 晚");
  await checkIn.click();
  await checkInCalendar.getByRole("button", { name: "2027年4月9日", exact: true }).click();
  await dialog.getByRole("button", { name: "儲存並關聯" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("退房日期不得早於入住日期。");
  await checkIn.click();
  await checkInCalendar.getByRole("button", { name: "清除日期" }).click();
  await checkOut.click();
  await checkOutCalendar.getByRole("button", { name: "清除日期" }).click();
  for (const [label, defaultTime] of [["入住時間", "15:00"], ["退房時間", "11:00"]]) {
    const time = dialog.getByRole("combobox", { name: label, exact: true });
    await expect(time).toHaveText(defaultTime);
    await time.click();
    const options = page.getByRole("listbox", { name: `${label}選項`, exact: true });
    await expect(options.getByRole("option")).toHaveCount(49);
    await options.getByRole("option", { name: "15:30", exact: true }).click();
    await expect(time).toHaveText("15:30");
    await time.click();
    await options.getByRole("option", { name: "時間待定", exact: true }).click();
    await expect(time).toHaveText("時間待定");
  }
  await dialog.getByRole("button", { name: "儲存並關聯" }).click();
  await expect(page.locator(".item-form").getByRole("button", { name: new RegExp(stayName), pressed: true })).toBeVisible();
  await page.locator(".item-form").getByRole("button", { name: "取消", exact: true }).click();
  await expect(hotel.getByRole("button", { name: "解除關聯" })).toHaveCount(0);
  const expandedStay = hotel.getByRole("button", { name: `前往住宿：${stayName}` });
  await expect(expandedStay).toHaveText(stayName);
  await hotel.getByRole("button", { name: "京都山科山樂酒店", exact: true }).click();
  await expect(expandedStay).toHaveCount(0);
  await expect(hotel.getByTitle("編輯", { exact: true })).toBeVisible();
  await expect(hotel.getByTitle("刪除", { exact: true })).toBeVisible();
  const stayTag = hotel.getByRole("button", { name: `查看住宿：${stayName}` });
  await expect(stayTag.locator("span")).toHaveCSS("text-overflow", "ellipsis");
  expect(await stayTag.locator("span").evaluate(label => label.scrollWidth > label.clientWidth)).toBe(true);
  await stayTag.click();
  const detail = stayCard(page, stayName);
  await expect(detail).toBeFocused();
  await expect(detail).toContainText("日期待定");
  const reference = detail.locator(".stay-references").getByRole("button", { name: /京都山科山樂酒店/ });
  await expect(reference).toContainText("時間待定");
  await expect(reference).not.toContainText("查看行程");
  await reference.click();
  await expect(hotel).toHaveClass(/expanded/);
  await hotel.getByTitle("編輯", { exact: true }).click();
  await openStaySettings(page.locator(".item-form"));
  const linkedChoice = page.locator(".item-form").getByRole("button", { name: new RegExp(stayName) });
  await linkedChoice.click();
  await expect(linkedChoice).toHaveAttribute("aria-pressed", "false");
  await page.locator(".item-form").getByRole("button", { name: "取消", exact: true }).click();
  await expect(hotel).toHaveClass(/expanded/);
  await expect(hotel.getByRole("button", { name: "選擇住宿", exact: true })).toHaveCount(0);
  await expect(hotel.getByRole("button", { name: /查看住宿|前往住宿/ })).toHaveCount(0);
});

test("other categories expose the picker in more settings and retain the link after a type change", async ({ page }) => {
  await page.goto("/demo/timeline");
  const card = page.locator('[data-timeline-item-id="f80646a7-0f2a-4217-a595-ae711690daf4"]');
  await card.getByTitle("編輯", { exact: true }).click();
  await expect(page.getByRole("button", { name: "選擇住宿", exact: true })).toHaveCount(0);
  await openStaySettings(page.locator(".item-form"));
  const stayChoices = page.locator(".item-form").getByRole("group", { name: "選擇住宿" });
  await expect(page.getByRole("dialog", { name: "關聯住宿", exact: true })).toHaveCount(0);
  const station = stayChoices.getByRole("button", { name: /京都車站旅館/ });
  const lakeside = stayChoices.getByRole("button", { name: /近江八幡湖畔旅宿/ });
  await expect(stayChoices.getByRole("button", { name: /京都河畔旅店/ })).toHaveCount(0);
  await lakeside.click();
  await expect(lakeside).toHaveAttribute("aria-pressed", "true");
  await station.click();
  await expect(station).toHaveAttribute("aria-pressed", "true");
  await expect(lakeside).toHaveAttribute("aria-pressed", "false");
  await page.locator(".item-form").getByRole("button", { name: "取消", exact: true }).click();
  await card.getByRole("button", { name: "查看住宿" }).click();
  await page.getByRole("button", { name: "編輯：京都車站旅館" }).click();
  await page.locator(".accommodation-form").getByLabel("住宿名稱").fill("新旅館名稱");
  await page.locator(".accommodation-form").getByRole("button", { name: "儲存住宿", exact: true }).click();
  await page.locator(".stay-references").getByRole("button", { name: /關西機場午餐/ }).click();
  await expect(card).toContainText("新旅館名稱");
  await card.getByTitle("編輯", { exact: true }).click();
  await page.getByRole("combobox", { name: "類型" }).click();
  await page.getByRole("option", { name: "景點" }).click();
  await page.locator(".item-form").getByRole("button", { name: "儲存", exact: true }).click();
  await expect(card).toContainText("新旅館名稱");
  await expect(card).toContainText("景點");
});

test("formal accommodation lists existing attachments without offering uploads", async ({ page }) => {
  const db = backend();
  db.rows.accommodations = [{ id: "stay", trip_id: "trip", name: "QA 住宿" }];
  db.rows.attachments = [{
    id: "proof",
    trip_id: "trip",
    target_type: "accommodation",
    target_id: "stay",
    file_name: "qa-confirmation.pdf",
  }];

  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "住宿資訊", exact: true }).click();
  const detail = page.locator(".accommodation-detail");
  await expect(detail.getByRole("button", { name: "qa-confirmation.pdf" })).toBeVisible();
  await expect(detail.locator('input[type="file"]')).toHaveCount(0);
});

test("accommodation date table selection and CRUD preserve booking fields", async ({ page }) => {
  await page.goto("/demo/accommodation");
  const list = page.locator(".stay-schedule-grid");
  const cardHeadings = page.locator(".stay-detail-stack .stay-card-title");
  const station = stayCard(page, "京都車站旅館");
  const lake = stayCard(page, "近江八幡湖畔旅宿");
  const lakeBand = list.getByRole("button", { name: /近江八幡湖畔旅宿 ·/ });
  await expect(cardHeadings).toHaveText(["京都車站旅館", "近江八幡湖畔旅宿", "京都河畔旅店"]);
  await expect(stayToggle(station)).toHaveAttribute("aria-expanded", "true");
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "false");
  await expect(lake).toContainText("3 晚");
  await expect(lake).toContainText("尚未預訂");
  await expect(lake.getByText("住宿地點")).toHaveCount(0);
  const collapsedNameSize = await lake.locator(".stay-card-title").evaluate((title) => getComputedStyle(title).fontSize);
  const iconPlacement = () => lake.locator(".stay-summary-icon").evaluate((icon) => {
    const box = icon.getBoundingClientRect();
    const card = icon.closest(".accommodation-detail").getBoundingClientRect();
    return [box.left - card.left, box.top - card.top, box.width, box.height].map(value => Math.round(value));
  });
  const collapsedIconPlacement = await iconPlacement();
  const links = station.locator(".stay-reference");
  await expect(links).toHaveCount(3);
  await expect(links.first()).toHaveCSS("border-top-width", "0px");
  await expect(links.nth(1)).toHaveCSS("border-top-width", "1px");
  await expect(links.first().locator("span").first()).toHaveText("04/06");
  await expect(links.last().locator("span").first()).toHaveText("04/06");
  await stayToggle(lake).click();
  const highlightDuration = () => lake.evaluate(card => card.getAnimations()
    .find(animation => animation.id === "stay-card-highlight")?.effect.getTiming().duration);
  expect(await highlightDuration()).toBe(600);
  await expect(stayToggle(lake)).toBeFocused();
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "true");
  expect(await iconPlacement()).toEqual(collapsedIconPlacement);
  await expect(stayToggle(station)).toHaveAttribute("aria-expanded", "true");
  await expect(lake).toHaveAttribute("data-selected", "true");
  await expect(lakeBand).toHaveAttribute("aria-pressed", "true");
  await expect(lake.locator(".stay-card-title")).toHaveCSS("font-size", collapsedNameSize);
  await lakeBand.click();
  expect(await highlightDuration()).toBe(600);
  await expect(lake).toBeFocused();
  await expect(lake).toBeInViewport({ ratio: 0.9 });
  await expect(stayToggle(station)).toHaveAttribute("aria-expanded", "false");
  await expect(lakeBand).toHaveAttribute("aria-pressed", "true");
  await expect(lake).toHaveAttribute("data-selected", "true");
  await stayToggle(lake).press("Enter");
  await expect(stayToggle(lake)).toBeFocused();
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "false");
  await expect(lakeBand).toHaveAttribute("aria-pressed", "false");
  const toolbar = page.locator(".stay-toolbar");
  const search = toolbar.getByRole("textbox", { name: "搜尋住宿" });
  await search.fill("demo-kyoto");
  await expect(cardHeadings).toHaveText(["京都車站旅館"]);
  await expect(list.getByRole("button", { name: /京都車站旅館 ·/ })).toBeVisible();
  await expect(lakeBand).toHaveCount(0);
  await search.fill("木屋町通");
  await expect(cardHeadings).toHaveText(["京都河畔旅店"]);
  await expect(list.locator(".stay-band")).toHaveCount(0);
  await search.clear();
  await expect(cardHeadings).toHaveCount(3);
  await expect(page.getByText(/預定住宿已覆蓋|晚已安排/)).toHaveCount(0);
  await expect(page.locator(".trip-header").getByRole("button", { name: "新增住宿", exact: true })).toHaveCount(0);
  await expect(page.locator(".accommodation-list").getByRole("button", { name: "新增住宿", exact: true })).toHaveCount(0);
  await toolbar.getByRole("button", { name: "新增住宿", exact: true }).click();
  let form = page.locator(".accommodation-form");
  const longStayName = "京都琵琶湖湖畔家庭旅遊度假村景觀雙臥室公寓長住館";
  await form.getByLabel("住宿名稱", { exact: true }).fill(longStayName);
  await form.getByLabel("預約代碼", { exact: true }).fill("BOOK-123");
  const stayTypeHelp = form.getByRole("button", { name: "住宿類型說明", exact: true });
  await stayTypeHelp.click();
  await expect(form.getByRole("group", { name: "住宿類型說明" })).toContainText("也可以關聯到行程卡");
  await stayTypeHelp.press("Escape");
  await expect(stayTypeHelp).toHaveAttribute("aria-expanded", "false");
  await expect(form.getByRole("combobox", { name: "退房時間", exact: true })).toHaveText("11:00");
  await form.getByRole("combobox", { name: "入住時間", exact: true }).getByText("15:00", { exact: true }).click();
  const checkInTimes = page.getByRole("listbox", { name: "入住時間選項", exact: true });
  await expect(checkInTimes.getByRole("option")).toHaveCount(49);
  await expect(checkInTimes.getByRole("option", { name: "16:32", exact: true })).toHaveCount(0);
  await checkInTimes.getByRole("option", { name: "16:30", exact: true }).click();
  await form.getByRole("radio", { name: "部分付款", exact: true }).check();
  const expenseField = form.getByRole("combobox", { name: "關聯支出", exact: true });
  await expenseField.press("ArrowDown");
  await expect(page.getByRole("listbox", { name: "關聯支出選項" })).toBeVisible();
  await expenseField.press("Escape");
  await expect(page.getByRole("listbox", { name: "關聯支出選項" })).toHaveCount(0);
  await expect(form).toBeVisible();
  await chooseStayExpense(page, "京都山科山樂酒店・2 晚 · NT$ 19,800");
  await form.getByLabel("抵達備註", { exact: true }).fill("晚到需先聯絡\n保留行李寄放資訊");
  await form.getByRole("button", { name: "儲存住宿", exact: true }).click();
  const detail = stayCard(page, longStayName);
  await expect(detail).toBeFocused();
  await expect(page.locator(".stay-detail-stack").first().locator(".stay-card-title").last()).toHaveText(longStayName);
  await expect(detail).toContainText("BOOK-123");
  await expect(detail).toContainText("16:30");
  await expect(detail).toContainText("部分付款");
  await expect(detail).toContainText("京都山科山樂酒店・2 晚");
  await expect(detail.locator(".stay-booking-price")).toContainText("實付總額");
  await expect(detail.locator(".stay-booking-price")).toContainText("NT$ 19,800");
  await stayToggle(detail).click();
  await expect(detail.locator(".stay-summary-price")).toContainText("NT$ 19,800");
  const longTitle = detail.locator(".stay-card-title");
  await expect(longTitle).toHaveAttribute("title", longStayName);
  const alignment = await detail.evaluate((card) => {
    const title = card.querySelector(".stay-card-title");
    const dates = card.querySelector(".stay-summary-dates");
    const bounds = title.getBoundingClientRect();
    const dateBounds = dates.getBoundingClientRect();
    return {
      truncated: title.scrollWidth > title.clientWidth && getComputedStyle(title).textOverflow === "ellipsis",
      rowOffset: Math.abs(bounds.top + bounds.height / 2 - dateBounds.top - dateBounds.height / 2),
      transparent: getComputedStyle(dates).backgroundColor === "rgba(0, 0, 0, 0)",
    };
  });
  expect(alignment.truncated).toBe(true);
  expect(alignment.rowOffset).toBeLessThan(1);
  expect(alignment.transparent).toBe(true);
  await stayToggle(detail).click();
  await expect(longTitle).toHaveText(longStayName);
  await expect(longTitle).toHaveCSS("white-space", "normal");
  await detail.getByRole("button", { name: `編輯：${longStayName}`, exact: true }).click();
  form = page.locator(".accommodation-form");
  await expect(form.getByLabel("預約代碼", { exact: true })).toHaveValue("BOOK-123");
  await form.getByLabel("住宿名稱", { exact: true }).fill("改名旅館");
  await form.getByRole("button", { name: "儲存住宿", exact: true }).click();
  const renamed = stayCard(page, "改名旅館");
  await expect(renamed.locator(".stay-booking-price")).toContainText("NT$ 19,800");
  await renamed.getByRole("button", { name: "編輯：改名旅館", exact: true }).click();
  await expect(form.getByRole("combobox", { name: "關聯支出", exact: true })).toContainText("京都山科山樂酒店・2 晚");
  await chooseStayExpense(page, "未關聯");
  await form.getByRole("button", { name: "儲存住宿", exact: true }).click();
  await expect(renamed.locator(".stay-booking-price")).toHaveCount(0);
  const deleteStay = renamed.getByRole("button", { name: "刪除：改名旅館", exact: true });
  const deleteDialog = page.getByRole("dialog", { name: "確認刪除住宿？", exact: true });
  await deleteStay.click();
  await expect(deleteDialog).toContainText("改名旅館");
  await expect(deleteDialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await deleteDialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(renamed).toBeVisible();
  await deleteStay.click();
  await deleteDialog.getByRole("button", { name: "確認刪除", exact: true }).click();
  await expect(renamed).toHaveCount(0);
  await expect(list.locator("button.stay-row-name")).toHaveCount(2);
});

test("accommodation preview separates booking, payment, tags and overlapping stays", async ({ page }) => {
  await page.goto("/demo/budget");
  const budgetSummary = page.getByLabel("旅程費用摘要");
  await expect(budgetSummary).toContainText("174,851");
  const expenseRows = page.locator(".bw-row");
  await expect(expenseRows).toHaveCount(32);
  await navigate(page, "住宿資訊");
  const schedule = page.locator(".stay-schedule-grid");
  const detail = stayCard(page, "京都河畔旅店");
  await expect(schedule.getByRole("button", { name: /京都河畔旅店/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "備選住宿" }).getByRole("article", { name: "京都河畔旅店" })).toBeVisible();
  await expect(stayToggle(detail)).toHaveCount(0);
  await expect(detail).toContainText("已預訂");
  await expect(detail.getByRole("link", { name: "開啟訂房網址" })).toHaveAttribute("href", "https://example.com/stay");
  await detail.getByRole("button", { name: "編輯：京都河畔旅店" }).click();
  const alternateEditor = page.getByRole("dialog", { name: "編輯住宿" });
  await expect(alternateEditor.getByRole("radio", { name: "備選住宿", exact: true })).toBeChecked();
  await expect(alternateEditor.getByRole("radio", { name: "未付款", exact: true })).toBeChecked();
  await expect(alternateEditor.getByRole("combobox", { name: "關聯支出" })).toHaveCount(0);
  const referenceAmount = alternateEditor.getByRole("spinbutton", { name: "參考總額（新台幣）" });
  await expect(referenceAmount).toHaveValue("16800");
  await referenceAmount.fill("18500");
  await alternateEditor.getByRole("button", { name: "儲存住宿", exact: true }).click();
  await expect(detail.locator(".stay-expense-amount")).toHaveText("參考總額NT$ 18,500");
  if (process.env.WORKSPACE_QA_DIR) {
    mkdirSync(process.env.WORKSPACE_QA_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.WORKSPACE_QA_DIR, "stay-alternate.png") });
  }

  await page.getByRole("button", { name: "新增住宿", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "新增住宿" });
  const checkInTrigger = editor.getByRole("button", { name: "選擇入住日期", exact: true });
  const checkOutTrigger = editor.getByRole("button", { name: "選擇退房日期", exact: true });
  await expect(checkInTrigger).toHaveText("日期待定");
  await expect(checkOutTrigger).toHaveText("日期待定");
  const nights = editor.getByRole("status", { name: "住宿晚數" });
  await expect(nights).toBeEmpty();
  if (process.env.WORKSPACE_QA_DIR) await page.screenshot({ path: join(process.env.WORKSPACE_QA_DIR, "stay-create.png") });
  await editor.getByLabel("住宿名稱").fill("同行者住宿");
  await checkInTrigger.getByText("日期待定", { exact: true }).click();
  const checkInCalendar = editor.getByRole("group", { name: "入住日期月曆", exact: true });
  await expect(checkInCalendar.getByRole("button", { name: "2027年4月4日", exact: true })).toBeDisabled();
  await expect(checkInCalendar.getByRole("button", { name: "2027年4月11日", exact: true })).toBeDisabled();
  await expect(checkInCalendar.getByRole("button", { name: "2027年4月10日", exact: true })).toBeEnabled();
  await checkInCalendar.getByRole("button", { name: "2027年4月5日", exact: true }).click();
  const checkOutCalendar = editor.getByRole("group", { name: "退房日期月曆", exact: true });
  await checkOutTrigger.click();
  await expect(checkOutCalendar.getByRole("button", { name: "2027年4月4日", exact: true })).toBeDisabled();
  await expect(checkOutCalendar.getByRole("button", { name: "2027年4月11日", exact: true })).toBeDisabled();
  await expect(checkOutCalendar.getByRole("button", { name: "2027年4月10日", exact: true })).toBeEnabled();
  await expect(checkOutCalendar.getByRole("button", { name: "2027年4月5日", exact: true })).toBeEnabled();
  await checkOutCalendar.getByRole("button", { name: "2027年4月6日", exact: true }).click();
  await expect(nights).toHaveText("共 1 晚");
  await checkInTrigger.click();
  await checkInCalendar.getByRole("button", { name: "2027年4月7日", exact: true }).click();
  await expect(checkOutTrigger).toHaveAttribute("aria-invalid", "true");
  await editor.getByRole("button", { name: "儲存住宿", exact: true }).click();
  await expect(editor.getByRole("alert")).toHaveText("退房日期不得早於入住日期。");
  await checkInTrigger.click();
  await checkInCalendar.getByRole("button", { name: "2027年4月5日", exact: true }).click();
  await checkOutTrigger.click();
  await checkOutCalendar.getByRole("button", { name: "清除日期", exact: true }).click();
  await expect(nights).toBeEmpty();
  await checkOutTrigger.click();
  await checkOutCalendar.getByRole("button", { name: "2027年4月6日", exact: true }).click();
  await editor.getByRole("radio", { name: "已預訂", exact: true }).check();
  await editor.getByRole("button", { name: "免費停車" }).click();
  await editor.getByRole("button", { name: "自訂標籤", exact: true }).click();
  await editor.getByLabel("自訂設施標籤").fill("自行車停放");
  await editor.getByRole("button", { name: "加入", exact: true }).click();
  await editor.getByLabel("訂房網址").fill("https://example.com/second-stay");
  await editor.getByRole("button", { name: "儲存住宿" }).click();
  const newCard = stayCard(page, "同行者住宿");
  await expect(newCard.locator(".stay-amenity-list")).toHaveText("免費停車自行車停放");
  await expect(newCard.getByRole("link", { name: "開啟訂房網址" })).toHaveAttribute("href", "https://example.com/second-stay");
  await expect(schedule.locator(".stay-band")).toHaveCount(3);
  await expect(schedule.getByRole("button", { name: /同行者住宿 ·/ })).toHaveCSS("grid-column-start", "2");
  const bands = schedule.locator(".stay-band");
  await expect(bands.nth(0)).toHaveCSS("background-color", "rgb(201, 222, 211)");
  await expect(bands.nth(1)).toHaveCSS("background-color", "rgb(229, 235, 215)");
  await expect(bands.nth(2)).toHaveCSS("background-color", "rgb(201, 222, 211)");

  await schedule.locator(".stay-row-name").filter({ hasText: "京都車站旅館" }).click();
  await stayCard(page, "京都車站旅館").getByRole("button", { name: "編輯：京都車站旅館" }).click();
  const edit = page.getByRole("dialog", { name: "編輯住宿" });
  const hotelExpense = "京都山科山樂酒店・2 晚";
  await chooseStayExpense(page, `${hotelExpense} · NT$ 19,800`);
  await edit.getByRole("button", { name: "儲存住宿" }).click();
  await expect(stayCard(page, "京都車站旅館")).toContainText(hotelExpense);
  await stayCard(page, "京都車站旅館").getByRole("button", { name: "編輯：京都車站旅館" }).click();
  await edit.getByRole("radio", { name: "備選住宿" }).check();
  await expect(edit.getByRole("radio", { name: "已預訂", exact: true })).toBeChecked();
  await edit.getByRole("button", { name: "儲存住宿" }).click();
  await expect(schedule.getByRole("button", { name: /京都車站旅館/ })).toHaveCount(0);
  await expect(schedule.locator(".stay-band")).toHaveCount(2);
  await expect(page.locator(".stay-detail-stack .stay-card-title")).toHaveText([
    "同行者住宿", "近江八幡湖畔旅宿", "京都車站旅館", "京都河畔旅店",
  ]);
  const converted = stayCard(page, "京都車站旅館");
  await converted.locator(".stay-reference").filter({ hasText: "起床出發" }).click();
  const linkedItinerary = page.locator('article[data-timeline-item-id="c0624f5f-2a47-4187-94ce-358d05f7c1b3"]');
  await expect(linkedItinerary).toHaveClass(/expanded/);
  await expect(linkedItinerary.getByRole("button", { name: "查看住宿：京都車站旅館", exact: true })).toHaveCount(0);
  await navigate(page, "住宿資訊");
  await expect(stayToggle(converted)).toHaveCount(0);
  await expect(converted.locator(".stay-expense-amount")).toHaveCount(0);
  await converted.getByRole("button", { name: "編輯：京都車站旅館" }).click();
  await edit.getByRole("radio", { name: "預定住宿" }).check();
  await expect(edit.getByRole("combobox", { name: "關聯支出" })).toHaveText("未關聯");
  await edit.getByRole("button", { name: "儲存住宿" }).click();
  await detail.getByRole("button", { name: "刪除：京都河畔旅店", exact: true }).click();
  const deleteDialog = page.getByRole("dialog", { name: "確認刪除住宿？", exact: true });
  await expect(deleteDialog).toContainText("京都河畔旅店");
  await deleteDialog.getByRole("button", { name: "確認刪除", exact: true }).click();
  await expect(detail).toHaveCount(0);
  await navigate(page, "預算管理");
  await expect(expenseRows).toHaveCount(32);
  await expect(budgetSummary).toContainText("174,851");
  await expect(page.getByRole("button", { name: hotelExpense, exact: true })).toBeVisible();
});

test("accommodation filters combine with search and toggle all formal cards", async ({ page }) => {
  await page.goto("/demo/accommodation");
  const filters = page.getByRole("group", { name: "篩選住宿" });
  const all = filters.getByRole("button", { name: "全部", exact: true });
  const scheduled = filters.getByRole("button", { name: "已排定", exact: true });
  const alternate = filters.getByRole("button", { name: "備選", exact: true });
  const collapse = page.getByRole("button", { name: "全部收合", exact: true });
  const expand = page.getByRole("button", { name: "全部展開", exact: true });
  const search = page.getByRole("textbox", { name: "搜尋住宿" });
  const schedule = page.locator(".stay-schedule-grid");
  const alternates = page.getByRole("region", { name: "備選住宿" });
  const station = stayCard(page, "京都車站旅館");
  const lake = stayCard(page, "近江八幡湖畔旅宿");

  await expect(all).toHaveAttribute("aria-pressed", "true");
  await stayToggle(lake).click();
  await expect(stayToggle(station)).toHaveAttribute("aria-expanded", "true");
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "true");
  await collapse.click();
  await expect(stayToggle(station)).toHaveAttribute("aria-expanded", "false");
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "false");
  await expect(expand).toBeFocused();
  await expect(station.locator(".stay-summary-icon")).toHaveCSS("background-color", "rgb(201, 222, 211)");
  await expect(lake.locator(".stay-summary-icon")).toHaveCSS("background-color", "rgb(229, 235, 215)");
  await search.fill("近江八幡");
  await expect(schedule.locator(".stay-band")).toHaveCSS("background-color", "rgb(229, 235, 215)");
  await expect(lake.locator(".stay-summary-icon")).toHaveCSS("background-color", "rgb(229, 235, 215)");
  await search.clear();
  await expect(schedule.locator("[aria-pressed=true]")).toHaveCount(0);
  await expand.click();
  await expect(stayToggle(station)).toHaveAttribute("aria-expanded", "true");
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "true");
  await expect(station.locator(".stay-detail-times")).toHaveCSS("background-color", "rgb(201, 222, 211)");
  await expect(lake.locator(".stay-detail-times")).toHaveCSS("background-color", "rgb(229, 235, 215)");
  await expect(collapse).toBeFocused();

  await scheduled.click();
  await expect(scheduled).toHaveAttribute("aria-pressed", "true");
  await expect(alternates).toHaveCount(0);
  await expect(lake).toContainText("尚未預訂");
  await search.fill("demo-kyoto");
  await expect(schedule.locator(".stay-band")).toHaveCount(1);
  await expect(station).toBeVisible();
  await expect(lake).toHaveCount(0);

  await alternate.click();
  await expect(alternate).toHaveAttribute("aria-pressed", "true");
  await expect(schedule).toHaveCount(0);
  await expect(alternates.getByRole("article")).toHaveCount(0);
  await expect(collapse.or(expand)).toHaveCount(0);
  await expect(alternates.getByRole("heading", { name: "備選住宿", exact: true })).toBeVisible();
  await expect(alternates.getByRole("button", { name: "新增備選住宿", exact: true })).toHaveCount(0);
  await expect(alternates).toHaveCSS("border-top-width", "0px");
  const addAlternate = page.getByRole("button", { name: "新增備選住宿", exact: true });
  await expect(addAlternate).toHaveCount(1);
  await expect(page.locator(".stay-overview").getByRole("button", { name: "新增備選住宿", exact: true })).toBeVisible();
  await search.clear();
  await expect(alternates.getByRole("article", { name: "京都河畔旅店" })).toBeVisible();

  await addAlternate.click();
  const editor = page.getByRole("dialog", { name: "新增住宿", exact: true });
  await expect(editor.getByRole("radio", { name: "備選住宿", exact: true })).toBeChecked();
  const newStayName = "篩選後新增的住宿";
  await editor.getByLabel("住宿名稱").fill(newStayName);
  await editor.getByRole("button", { name: "儲存住宿", exact: true }).click();
  await expect(alternate).toHaveAttribute("aria-pressed", "true");
  await expect(alternates.getByRole("article", { name: newStayName })).toBeFocused();

  await all.click();
  await expect(alternates.locator(".stay-toolbar")).toBeVisible();
  await expect(alternates).toHaveCSS("border-top-width", "1px");
  const lakeRow = schedule.getByRole("button", { name: /近江八幡湖畔旅宿 ·/ });
  await lakeRow.click();
  await expect(lake).toBeFocused();
  await expect(stayToggle(lake)).toHaveAttribute("aria-expanded", "true");

  await alternate.click();
  await alternates.getByRole("button", { name: `編輯：${newStayName}`, exact: true }).click();
  const edit = page.getByRole("dialog", { name: "編輯住宿", exact: true });
  await edit.getByRole("radio", { name: "預定住宿", exact: true }).check();
  await edit.getByRole("button", { name: "儲存住宿", exact: true }).click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(stayCard(page, newStayName)).toBeFocused();
});

async function openStaySwap(page, formalName, alternateName) {
  await stayCard(page, formalName).getByRole("button", { name: "切換住宿" }).click();
  const dialog = page.getByRole("dialog", { name: "切換住宿", exact: true });
  await dialog.getByRole("radio", { name: new RegExp(alternateName) }).check();
  return dialog;
}

test("accommodation expands itinerary overflow and opens a long note in a dialog", async ({ page }) => {
  await page.goto("/demo/accommodation");
  const card = stayCard(page, "京都車站旅館");
  const references = card.locator(".stay-references");
  await expect(card.locator(".stay-detail-times")).toContainText("2 晚");
  const swap = card.getByRole("button", { name: "切換住宿" });
  await expect(swap).toHaveAttribute("title", "切換住宿");
  await expect(swap).toHaveText("");
  const iconOffset = await swap.evaluate(button => {
    const control = button.getBoundingClientRect();
    const icon = button.querySelector("svg").getBoundingClientRect();
    return Math.hypot(icon.x + icon.width / 2 - control.x - control.width / 2,
      icon.y + icon.height / 2 - control.y - control.height / 2);
  });
  expect(iconOffset).toBeLessThan(1);
  await swap.click();
  const swapDialog = page.getByRole("dialog", { name: "切換住宿", exact: true });
  await expect(swapDialog.getByRole("button", { name: "確認切換" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(swap).toBeFocused();
  const arrowOffset = await card.locator(".stay-detail-times").evaluate(band => {
    const [arrival, departure] = [...band.querySelectorAll("strong")].map(item => item.getBoundingClientRect());
    const arrow = band.querySelector("svg").getBoundingClientRect();
    return Math.hypot(arrow.x + arrow.width / 2 - (arrival.right + departure.left) / 2,
      arrow.y + arrow.height / 2 - arrival.y - arrival.height / 2);
  });
  expect(arrowOffset).toBeLessThan(1);
  const rows = references.locator(".stay-reference");
  const expand = references.getByRole("button", { name: "展開其餘 1 筆關聯行程" });
  const collapse = references.getByRole("button", { name: "收合關聯行程" });
  const breakfast = references.getByRole("button", { name: /飯店早餐/ });
  await expect(rows).toHaveCount(3);
  await expect(breakfast).toHaveCount(0);
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.press("Enter");
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(rows).toHaveCount(4);
  await expect(rows.last()).toContainText("飯店早餐");
  await expect(breakfast).toContainText("04/07");
  await collapse.click();
  await expect(rows).toHaveCount(3);
  await expect(expand).toBeFocused();
  await expect(card.getByRole("button", { name: "查看完整抵達備註" })).toHaveCount(0);

  await card.getByRole("button", { name: "編輯：京都車站旅館" }).click();
  const notes = "入住時出示護照與訂房確認信。\n可先寄放行李，再開始第一天行程。\n晚到請先聯絡旅館。";
  await page.getByLabel("抵達備註").fill(notes);
  await page.getByRole("button", { name: "儲存住宿" }).click();
  const more = card.getByRole("button", { name: "查看完整抵達備註" });
  await expect(more).toBeVisible();
  await expect.poll(() => card.locator(".stay-note-preview p").evaluate(note =>
    note.clientHeight === Math.round(2 * parseFloat(getComputedStyle(note).lineHeight)) &&
    note.scrollHeight > note.clientHeight)).toBe(true);
  if (process.env.WORKSPACE_QA_DIR) {
    mkdirSync(process.env.WORKSPACE_QA_DIR, { recursive: true });
    await card.screenshot({ path: join(process.env.WORKSPACE_QA_DIR, "formal-accommodation-card.png") });
  }
  await more.click();
  const dialog = page.getByRole("dialog", { name: "抵達備註", exact: true });
  await expect(dialog.locator("p")).toHaveText(notes);
  await dialog.getByRole("button", { name: "關閉", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();

  await expand.click();
  await breakfast.click();
  const itinerary = page.locator('[data-timeline-item-id="612dacb6-4d57-41c6-8272-b66ed1433315"]');
  await expect(itinerary).toHaveClass(/expanded/);
});

test("accommodation switch uses alternate dates and clears both stays' budget and Timeline references", async ({ page }) => {
  await page.goto("/demo/timeline");
  const hotel = page.locator('article.timeline-item[data-timing="untimed"]')
    .filter({ has: page.getByRole("heading", { name: "京都山科山樂酒店", exact: true }) });
  await hotel.click();
  await hotel.click();
  await hotel.getByTitle("編輯", { exact: true }).click();
  await openStaySettings(page.locator(".item-form"));
  const stationChoice = page.locator(".item-form").getByRole("button", { name: /京都車站旅館/ });
  await stationChoice.click();
  await expect(stationChoice).toHaveAttribute("aria-pressed", "true");
  await page.locator(".item-form").getByRole("button", { name: "取消", exact: true }).click();
  await hotel.getByRole("button", { name: "查看住宿" }).click();

  const formalName = "京都車站旅館";
  const alternateName = "京都河畔旅店";
  const original = stayCard(page, formalName);
  const candidate = stayCard(page, alternateName);
  const schedule = page.getByLabel("住宿日期表");
  await expect(original.locator(".stay-reference")).toHaveCount(3);
  await expect(candidate.locator(".stay-reference")).toHaveCount(0);
  await expect(candidate).toContainText("NT$ 16,800");
  await original.getByRole("button", { name: `編輯：${formalName}` }).click();
  const expenseName = "京都山科山樂酒店・2 晚";
  await chooseStayExpense(page, `${expenseName} · NT$ 19,800`);
  await page.getByRole("button", { name: "儲存住宿" }).click();
  await expect(original).toContainText(expenseName);

  const dialog = await openStaySwap(page, formalName, alternateName);
  await expect(dialog.getByRole("radio", { name: "使用備選日期" })).toBeChecked();
  for (const radio of await dialog.getByRole("radio").all()) {
    await expect(radio).toHaveCSS("width", "16px");
    await expect(radio).toHaveCSS("height", "16px");
  }
  await expect(dialog).toContainText("04/05 晚尚無預定住宿");
  await dialog.getByRole("button", { name: "切換住宿說明", exact: true }).click();
  const swapHelp = dialog.getByRole("group", { name: "切換住宿說明" });
  await expect(swapHelp.getByRole("listitem")).toHaveCount(4);
  await expect(swapHelp).toContainText("將沿用原預定住宿的日期");
  await swapHelp.getByRole("button", { name: "關閉切換住宿說明" }).click();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(original).toContainText(expenseName);
  await expect(candidate).toContainText("NT$ 16,800");
  await (await openStaySwap(page, formalName, alternateName)).getByRole("button", { name: "確認切換" }).click();

  await expect(candidate).toBeFocused();
  await expect(schedule.getByRole("button", { name: /京都河畔旅店 · 2027-04-06 → 2027-04-08/ })).toBeVisible();
  const alternates = page.getByRole("region", { name: "備選住宿" });
  await expect(alternates.getByRole("article", { name: formalName })).toContainText("04/05");
  await expect(original.locator(".stay-reference")).toHaveCount(0);
  await expect(candidate.locator(".stay-reference")).toHaveCount(0);
  await expect(candidate.getByText("關聯支出", { exact: true })).toHaveCount(0);

  await candidate.getByRole("button", { name: `編輯：${alternateName}` }).click();
  await expect(page.getByRole("combobox", { name: "關聯支出" })).toHaveText("未關聯");
  await page.getByRole("button", { name: "取消" }).click();
  await original.getByRole("button", { name: `編輯：${formalName}` }).click();
  await expect(page.getByRole("spinbutton", { name: "參考總額（新台幣）" })).toHaveValue("");
  await page.getByRole("button", { name: "取消" }).click();

  await navigate(page, "行程路線");
  await expect(hotel).toBeVisible();
  await expect(hotel.getByRole("button", { name: "查看住宿" })).toHaveCount(0);
  await page.getByRole("button", { name: "DAY 2 4/6", exact: true }).click();
  const morning = page.locator('article[data-timeline-item-id="c0624f5f-2a47-4187-94ce-358d05f7c1b3"]');
  await expect(morning).toBeVisible();
  await expect(morning.getByRole("button", { name: "查看住宿" })).toHaveCount(0);
  await navigate(page, "預算管理");
  await expect(page.getByRole("button", { name: expenseName, exact: true })).toBeVisible();
  await expect(page.getByLabel("旅程費用摘要")).toContainText("174,851");
});

test("accommodation switch supports the original dates and confirms equal dates without a date choice", async ({ page }) => {
  await page.goto("/demo/accommodation");
  const formalName = "京都車站旅館";
  const alternateName = "京都河畔旅店";
  const dialog = await openStaySwap(page, formalName, alternateName);
  await dialog.getByRole("radio", { name: "沿用原預定住宿日期" }).check();
  await expect(dialog.getByText(/尚無預定住宿/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "確認切換" }).click();
  await expect(page.getByRole("button", { name: /京都河畔旅店 · 2027-04-05 → 2027-04-07/ })).toBeVisible();
  const reverseDialog = await openStaySwap(page, alternateName, formalName);
  await expect(reverseDialog.getByRole("radio", { name: "使用備選日期" })).toHaveCount(0);
  await reverseDialog.getByRole("button", { name: "確認切換" }).click();
  await expect(page.getByRole("button", { name: /京都車站旅館 · 2027-04-05 → 2027-04-07/ })).toBeVisible();
  await expect(stayCard(page, alternateName).locator(".stay-expense-amount")).toHaveCount(0);
});

for (const missing of ["退房日期", "退房時間"]) {
  test(`accommodation switch inherits original dates when the alternate lacks ${missing}`, async ({ page }) => {
    await page.goto("/demo/accommodation");
    const formalName = "京都車站旅館";
    const alternateName = "京都河畔旅店";
    await stayCard(page, alternateName).getByRole("button", { name: `編輯：${alternateName}` }).click();
    const editor = page.getByRole("dialog", { name: "編輯住宿" });
    if (missing === "退房日期") {
      await editor.getByRole("button", { name: "選擇退房日期" }).click();
      await editor.getByRole("button", { name: "清除日期" }).click();
    } else {
      await editor.getByRole("combobox", { name: "退房時間", exact: true }).click();
      await page.getByRole("listbox", { name: "退房時間選項" }).getByRole("option", { name: "時間待定" }).click();
    }
    await editor.getByRole("button", { name: "儲存住宿" }).click();
    const swap = await openStaySwap(page, formalName, alternateName);
    await expect(swap.getByRole("radio", { name: "使用備選日期" })).toHaveCount(0);
    await expect(swap.getByText("沿用原預定住宿日期")).toBeVisible();
    await swap.getByRole("button", { name: "確認切換" }).click();
    await expect(page.getByRole("button", { name: /京都河畔旅店 · 2027-04-05 → 2027-04-07/ })).toBeVisible();
  });
}

test("todo completion, filtering, linked guides and CRUD stay usable", async ({ page }) => {
  await page.goto("/demo/todo");
  const panel = page.locator(".todo-panel");
  await page.getByRole("checkbox", { name: "完成待辦：申請旅遊保險", exact: true }).check();
  await expect(page.getByRole("progressbar", { name: "準備進度", exact: true })).toHaveAttribute("value", "2");
  await panel.getByRole("button", { name: "未完成", exact: true }).click();
  await expect(panel.locator(".todo-row")).toHaveCount(1);
  await page.getByLabel("搜尋待辦", { exact: true }).fill("不存在");
  await expect(panel).toContainText("沒有符合條件的待辦");
  await page.getByLabel("搜尋待辦", { exact: true }).fill("");
  await panel.getByRole("button", { name: "全部", exact: true }).click();
  await panel.getByRole("button", { name: "新增待辦", exact: true }).click();
  let form = panel.locator("form");
  await form.getByLabel("標題", { exact: true }).fill("確認交通票券");
  await form.getByLabel("負責人", { exact: true }).selectOption("demo-a");
  await form.getByLabel("連結指南", { exact: true }).selectOption("demo-guide-1");
  await form.getByLabel("說明", { exact: true }).fill("確認使用日期與範圍");
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  const row = panel.locator(".todo-row").filter({ hasText: "確認交通票券" });
  await expect(row).toContainText("Dennis");
  await expect(row).toContainText("京都車站資訊");
  await row.getByRole("button", { name: "編輯：確認交通票券", exact: true }).click();
  form = panel.locator("form");
  await expect(form.getByLabel("負責人", { exact: true })).toHaveValue("demo-a");
  await form.getByLabel("說明", { exact: true }).fill("確認完畢");
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(row).toContainText("確認完畢");
  await row.getByRole("button", { name: "刪除：確認交通票券", exact: true }).click();
  await expect(row).toHaveCount(0);
  const guide = page.locator(".guide-panel");
  await guide.getByRole("button", { name: "新增指南", exact: true }).click();
  await guide.locator("form").getByLabel("標題", { exact: true }).fill("票券使用說明");
  await guide.locator("form").getByLabel("URL", { exact: true }).fill("https://example.com/ticket");
  await guide.getByRole("button", { name: "儲存", exact: true }).click();
  let card = guide.locator(".guide-card").filter({ hasText: "票券使用說明" });
  await expect(card.getByRole("link", { name: "開啟連結" })).toHaveAttribute("href", "https://example.com/ticket");
  await card.getByRole("button", { name: "編輯：票券使用說明", exact: true }).click();
  await guide.locator("form").getByLabel("說明", { exact: true }).fill("已更新說明");
  await guide.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(card).toContainText("已更新說明");
  await card.getByRole("button", { name: "刪除：票券使用說明", exact: true }).click();
  await expect(card).toHaveCount(0);
});

test("luggage CRUD and assignee packing synchronize without a second confirmation", async ({ page }) => {
  await page.goto("/demo/luggage");
  const personal = page.locator(".luggage-column").first();
  const team = page.locator(".luggage-column").last();
  await personal.getByLabel("個人行李名稱", { exact: true }).fill("旅行轉接頭");
  await personal.getByRole("combobox", { name: "個人行李分類", exact: true }).fill("電子用品");
  await personal.getByRole("button", { name: "新增個人行李", exact: true }).click();
  await expect(personal.getByLabel("個人行李名稱", { exact: true })).toHaveValue("");
  const initialPacked = Number(await page.getByRole("progressbar", { name: "我的準備進度", exact: true }).getAttribute("aria-valuenow"));
  await page.getByRole("checkbox", { name: "準備：旅行轉接頭", exact: true }).check();
  await expect(page.getByRole("progressbar", { name: "我的準備進度", exact: true })).toHaveAttribute("aria-valuenow", String(initialPacked + 1));
  await personal.getByRole("button", { name: "編輯：旅行轉接頭", exact: true }).click();
  await expect(personal.getByRole("combobox", { name: "編輯個人行李分類", exact: true })).toHaveCount(0);
  await personal.getByLabel("編輯個人行李名稱", { exact: true }).fill("兩孔轉接頭");
  await personal.getByLabel("編輯個人行李名稱", { exact: true }).press("Enter");
  await personal.getByRole("button", { name: "編輯：兩孔轉接頭", exact: true }).click();
  await personal.getByRole("button", { name: "刪除：兩孔轉接頭", exact: true }).click();
  await page.getByRole("dialog", { name: "刪除物品？" }).getByRole("button", { name: "刪除", exact: true }).click();
  await personal.getByLabel("個人行李名稱", { exact: true }).fill("雨備地墊");
  await personal.getByRole("button", { name: "新增個人行李", exact: true }).click();
  await dragLuggage(page, "雨備地墊", "demo-peter", "personal");
  const shared = team.locator(".shared-luggage-row").filter({ hasText: "雨備地墊" });
  await shared.getByRole("checkbox", { name: "成員已備妥：雨備地墊", exact: true }).check();
  await expect(shared.getByRole("checkbox")).toHaveCount(1);
  await expect(personal.locator(".assigned-shared-list").filter({ hasText: "雨備地墊" }).getByRole("checkbox").last()).toBeChecked();
  await expect(shared).toHaveClass(/packed/);
  await shared.getByRole("button", { name: "編輯：雨備地墊", exact: true }).click();
  await team.getByLabel("編輯共用物品名稱", { exact: true }).fill("變更尚未儲存");
  await team.getByLabel("編輯共用物品名稱", { exact: true }).press("Escape");
  await page.getByRole("dialog", { name: "您有未儲存的變更", exact: true }).getByRole("button", { name: "不儲存", exact: true }).click();
  await expect(shared).toBeVisible();
  await shared.getByRole("button", { name: "編輯：雨備地墊", exact: true }).click();
  await team.getByRole("button", { name: "刪除：雨備地墊", exact: true }).click();
  await page.getByRole("dialog", { name: "刪除物品？" }).getByRole("button", { name: "刪除", exact: true }).click();
  await expect(shared).toHaveCount(0);
});

test("settlement uses native payment in planning and settled scenarios", async ({ page }) => {
  await page.goto("/demo/settlement?budgetTools=1");
  const summary = page.locator(".travel-workspace-summary");
  await expect(summary).not.toContainText("出發前預算");
  await expect(page.locator(".settlement-row")).toHaveCount(6);
  const amountBefore = await summary.textContent();
  await navigate(page, "預算管理");
  const lunch = page.locator(".bw-row").filter({ has: page.getByRole("button", { name: "Day 1・關西機場午餐", exact: true }) });
  await lunch.getByRole("button", { name: "Day 1・關西機場午餐", exact: true }).click();
  await page.getByRole("button", { name: "付款狀態", exact: true }).click();
  await expect(lunch).toContainText("已付款");
  await navigate(page, "分帳結算");
  await expect(summary).not.toHaveText(amountBefore);
  // Section navigation intentionally returns to the default UI without opt-in Demo tools.
  await page.goto("/demo/settlement?budgetTools=1");
  await page.getByRole("combobox", { name: "Demo 情境", exact: true }).click();
  await page.getByRole("option", { name: "旅程結算", exact: true }).click();
  await expect(summary).not.toContainText("出發前預算");
  await expect(summary).toContainText("實際金額");
  const settledTotal = await summary.locator("div").first().textContent();
  await navigate(page, "預算管理");
  await page.getByRole("tab", { name: "預算", exact: true }).click();
  await expect(page.locator(".bw-row")).toHaveCount(32);
  await navigate(page, "分帳結算");
  await expect(summary.locator("div").first()).toHaveText(settledTotal);
  await expect(page.locator(".transfer-row")).not.toHaveCount(0);
});

for (const entry of [
  { route: "accommodation", name: "住宿資訊", edit: "京都車站旅館", scope: ".accommodation-form", field: "住宿名稱" },
  { route: "todo", name: "待辦指南", edit: "申請旅遊保險", scope: ".todo-panel form", field: "標題" },
  { route: "todo", name: "待辦指南", edit: "京都車站資訊", scope: ".guide-panel form", field: "標題" },
  { route: "luggage", name: "行李清單", edit: "護照", scope: ".luggage-column:first-child .lb-inline-editor", field: "編輯個人行李名稱" },
]) {
  test(`${entry.route} ${entry.edit} protects navigation and keeps support data isolated by trip`, async ({ page }) => {
    await page.goto(`/demo/${entry.route}`);
    await page.getByRole("button", { name: `編輯：${entry.edit}`, exact: true }).click();
    const field = page.locator(entry.scope).getByLabel(entry.field, { exact: true });
    const updated = `${entry.edit}・整合測試`;
    await field.fill(updated);
    if (entry.route === "accommodation") {
      const editor = page.getByRole("dialog", { name: "編輯住宿" });
      await editor.getByRole("button", { name: "取消", exact: true }).click();
      const confirmation = page.getByRole("dialog", { name: "放棄尚未儲存的變更？" });
      await expect(confirmation).toBeVisible();
      await confirmation.getByRole("button", { name: "取消", exact: true }).click();
      await expect(field).toHaveValue(updated);
      await editor.getByRole("button", { name: "儲存住宿", exact: true }).click();
      await navigate(page, "預算管理");
    } else {
      await navigate(page, "預算管理");
      const guard = page.getByRole("dialog", { name: "您有未儲存的變更" });
      if (entry.route === "luggage") await expect(guard).toHaveCount(0);
      else {
        await expect(guard).toBeVisible();
        await expect(field).toHaveValue(updated);
        await guard.getByRole("button", { name: "儲存", exact: true }).click();
      }
    }
    await expect(page.locator(".bw-row")).toHaveCount(32);
    await navigate(page, entry.name);
    await expect(page.getByRole("button", { name: `編輯：${updated}`, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "系統測試專用", exact: true }).click();
    await expect(page.getByRole("button", { name: `編輯：${updated}`, exact: true })).toHaveCount(0);
    if (entry.route === "accommodation") {
      const emptyTable = page.locator(".accommodation-list");
      await expect(emptyTable.getByText("沒有預定住宿", { exact: true })).toBeVisible();
      await page.locator(".stay-toolbar").getByRole("button", { name: "新增住宿", exact: true }).click();
      const createStay = page.getByRole("dialog", { name: "新增住宿", exact: true });
      await expect(createStay.getByLabel("住宿名稱", { exact: true })).toHaveValue("");
      await expect(createStay.getByRole("radio", { name: "預定住宿", exact: true })).toBeChecked();
      await createStay.getByRole("button", { name: "取消", exact: true }).click();
      const alternates = page.getByRole("region", { name: "備選住宿", exact: true });
      await expect(alternates.getByRole("article")).toHaveCount(0);
      await alternates.getByRole("button", { name: "新增備選住宿", exact: true }).click();
      await expect(createStay.getByRole("radio", { name: "備選住宿", exact: true })).toBeChecked();
      await expect(createStay.getByRole("combobox", { name: "關聯支出" })).toHaveCount(0);
      await createStay.getByLabel("住宿名稱", { exact: true }).fill("測試備選旅店");
      await createStay.getByRole("button", { name: "儲存住宿", exact: true }).click();
      await expect(alternates.getByRole("article", { name: "測試備選旅店", exact: true })).toBeVisible();
      await expect(emptyTable.getByText("沒有預定住宿", { exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "京都琵琶湖之旅-TEST", exact: true }).click();
    await expect(page.getByRole("button", { name: `編輯：${updated}`, exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: `編輯：${entry.edit}`, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `編輯：${updated}`, exact: true })).toHaveCount(0);
  });
}

for (const route of ["accommodation", "todo", "luggage", "settlement"]) {
  test(`${route} desktop layout and demo infrastructure isolation`, async ({ page }) => {
    const failures = [], requests = [];
    page.on("pageerror", (error) => failures.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") failures.push(message.text()); });
    page.on("request", (request) => { if (/^https?:\/\/[^/]*supabase|\/(auth|rest|storage|realtime)\/v1\//i.test(request.url())) requests.push(request.url()); });
    await page.goto(`/demo/${route}`);
    await expect(page.locator(route === "accommodation" ? ".stay-toolbar .primary-button" : route === "luggage" ? ".lb-column-heading" : ".travel-workspace-heading").first()).toBeVisible();
    for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 1000 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(size);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      expect(await page.locator(".travel-workspace").evaluate((root) => Array.from(root.querySelectorAll("input,select,button:not(.stay-schedule-scroll button)")).filter((el) => el.getBoundingClientRect().width > 0).every((el) => el.getBoundingClientRect().right <= document.documentElement.clientWidth))).toBe(true);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (process.env.WORKSPACE_QA_DIR) {
      mkdirSync(process.env.WORKSPACE_QA_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.WORKSPACE_QA_DIR, `${route}-desktop.png`), fullPage: true });
    }
    if (route === "accommodation") {
      await page.setViewportSize({ width: 1440, height: 680 });
      const scrollLayout = await page.locator(".accommodation-panel").evaluate((panel) => {
        const workspace = panel.closest("main");
        const header = workspace.querySelector(".trip-header");
        panel.scrollTop = 150;
        return {
          scrollerTop: panel.getBoundingClientRect().top,
          headerBottom: header.getBoundingClientRect().bottom,
          workspaceScroll: workspace.scrollTop,
          panelScroll: panel.scrollTop,
          gutter: getComputedStyle(panel).scrollbarGutter,
        };
      });
      expect(scrollLayout.scrollerTop).toBeCloseTo(scrollLayout.headerBottom);
      expect(scrollLayout.workspaceScroll).toBe(0);
      expect(scrollLayout.panelScroll).toBeGreaterThan(0);
      expect(scrollLayout.gutter).toBe("auto");
      await page.getByRole("button", { name: "編輯：京都車站旅館", exact: true }).click();
      await page.locator("form").getByLabel("住宿名稱", { exact: true }).fill("僅本機輸入");
    } else if (route === "todo") {
      await page.getByRole("button", { name: "編輯：申請旅遊保險", exact: true }).click();
      await page.locator(".todo-panel form").getByLabel("標題", { exact: true }).fill("僅本機輸入");
    } else if (route === "luggage") {
      await page.getByRole("button", { name: "編輯：護照", exact: true }).click();
      await page.getByLabel("編輯個人行李名稱", { exact: true }).fill("僅本機輸入");
    }
    await page.clock.runFor(700); // Exceeds the autosave debounce to detect accidental draft writes.
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /draft|lock/i.test(key)))).toEqual([]);
    expect(requests).toEqual([]);
    expect(failures).toEqual([]);
  });
}
