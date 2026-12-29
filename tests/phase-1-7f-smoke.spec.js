import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { roundMinutesUpToStep } from "../src/lib/timelineTime.js";

const baseUrl = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:5173";
let viteServer = null;

async function isServerReady() {
  try {
    const response = await fetch(baseUrl);
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await isServerReady()) return;
    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });
  }
  throw new Error(`Timed out waiting for ${baseUrl}`);
}

test.beforeAll(async () => {
  if (await isServerReady()) return;
  viteServer = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--host", new URL(baseUrl).hostname, "--port", new URL(baseUrl).port || "5173"],
    {
      cwd: process.cwd(),
      stdio: "ignore",
      windowsHide: true,
    },
  );
  await waitForServer();
});

test.afterAll(() => {
  if (viteServer && !viteServer.killed) {
    viteServer.kill();
  }
});

function collectConsoleFailures(page) {
  const failures = [];
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(message.text());
  });
  page.on("pageerror", (error) => failures.push(error.message));
  return failures;
}

function collectSupabaseRequests(page) {
  const requests = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:\/\/[^/]*supabase/i.test(url) || /\/auth\/v1\/|\/rest\/v1\/|\/realtime\/v1\//i.test(url)) requests.push(url);
  });
  return requests;
}

async function setTimelineTime(form, name, value) {
  const field = form.locator(`.timeline-segmented-time-field[data-name="${name}"]`);
  await field.locator(".timeline-time-menu-toggle").click();
  await field.getByRole("option", { name: value, exact: true }).click();
}

async function addDemoVisitFromMap(page) {
  await page.locator(".timeline-add-button").click();
  const search = page.getByRole("textbox", { name: "搜尋地點或貼上 Google Maps 連結" });
  await expect(search).toBeFocused();
  await search.fill("https://www.google.com/maps?q=35.01,135.75");
  await search.press("Enter");
  await page.getByRole("button", { name: "加入行程", exact: true }).click();
}

async function openDemoNewVisitForm(page, title, startTime, endTime) {
  await addDemoVisitFromMap(page);
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await expect(form.locator(".form-mode-label")).toHaveText("新增行程");
  await form.locator('input[name="location_name"]').fill(title);
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await form.getByRole("button", { name: /^地圖點位/ }).click();
  const mapUrlInput = form.locator('.visit-map-url-editor input[name="map_url"]');
  await mapUrlInput.fill("https://www.google.com/maps?q=25.033,121.5654");
  await mapUrlInput.blur();
  await form.getByRole("button", { name: "返回更多設定", exact: true }).click();
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await expect(form.locator(".visit-map-url-editor")).toHaveCount(0);
  if (startTime !== null) await setTimelineTime(form, "start_time", startTime);
  if (endTime !== null) await setTimelineTime(form, "end_time", endTime);
  return form;
}

for (const layout of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 900, height: 800 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`Phase 5.8b ${layout.name} keeps the Map behind the Dayboard`, async ({ page }) => {
    await page.setViewportSize({ width: layout.width, height: layout.height });
    await page.goto("/demo/timeline");

    const metrics = await page.evaluate(() => {
      const workbench = document.querySelector(".timeline-workbench:not(.hidden-section)");
      const board = workbench?.querySelector(".itinerary-panel");
      const map = workbench?.querySelector(".side-panels > .route-panel");
      const tabs = document.querySelector(".timeline-top-row .day-tabs-shell");
      const rect = (element) => {
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return { bottom: box.bottom, left: box.left, right: box.right, top: box.top, width: box.width };
      };
      const workbenchRect = rect(workbench);
      const boardRect = rect(board);
      const mapRect = rect(map);
      const tabsRect = rect(tabs);
      const workspace = document.querySelector(".workspace");
      const boardStyle = board ? getComputedStyle(board) : null;
      const scrollbarStyle = board ? getComputedStyle(board, "::-webkit-scrollbar") : null;
      const scrollbarButtonStyle = board ? getComputedStyle(board, "::-webkit-scrollbar-button") : null;
      return {
        boardOverflowY: boardStyle?.overflowY ?? null,
        boardPadding: boardStyle?.padding ?? null,
        boardRect,
        boardScrollbarButtonDisplay: scrollbarButtonStyle?.display ?? null,
        boardScrollbarButtonHeight: scrollbarButtonStyle?.height ?? null,
        boardScrollbarGutter: boardStyle?.scrollbarGutter ?? null,
        boardScrollbarWidth: scrollbarStyle?.width ?? null,
        mapRect,
        pageClientWidth: document.documentElement.clientWidth,
        pageScrollWidth: document.documentElement.scrollWidth,
        tabsRight: tabsRect?.right ?? null,
        viewportHeight: window.innerHeight,
        workspacePaddingBottom: workspace ? getComputedStyle(workspace).paddingBottom : null,
        workbenchRect,
      };
    });

    expect(metrics.workbenchRect).not.toBeNull();
    expect(metrics.boardRect).not.toBeNull();
    expect(metrics.mapRect).not.toBeNull();
    expect(metrics.boardOverflowY).toBe("auto");
    expect(metrics.mapRect.width).toBeGreaterThanOrEqual(metrics.workbenchRect.width - 2);
    expect(metrics.boardRect.width).toBeLessThanOrEqual(metrics.workbenchRect.width);
    expect(metrics.boardRect.left).toBeLessThan(metrics.mapRect.right);
    expect(metrics.boardRect.top).toBeLessThan(metrics.mapRect.bottom);
    expect(metrics.pageScrollWidth).toBeLessThanOrEqual(metrics.pageClientWidth + 1);
    expect(metrics.tabsRight).toBeLessThanOrEqual(metrics.pageClientWidth + 1);
    if (layout.width > 1100) {
      expect(Math.abs(metrics.boardRect.left - metrics.workbenchRect.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(metrics.boardRect.right - metrics.tabsRight)).toBeLessThanOrEqual(1);
      expect(metrics.boardPadding).toBe("0px 6px 5px 10px");
      expect(metrics.boardScrollbarGutter).toBe("stable");
      expect(metrics.boardScrollbarWidth).toBe("4px");
      expect(metrics.boardScrollbarButtonDisplay).toBe("none");
      expect(metrics.boardScrollbarButtonHeight).toBe("0px");
      expect(metrics.workspacePaddingBottom).toBe("0px");
      expect(metrics.workbenchRect.bottom).toBeGreaterThanOrEqual(metrics.viewportHeight - 1);
      expect(metrics.workbenchRect.bottom).toBeLessThanOrEqual(metrics.viewportHeight + 3);
    }
  });
}

test("Phase 5.8 trip header typography stays consistent while renaming", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/timeline");

  const header = page.locator(".trip-header");
  const titleButton = header.locator(".trip-header-title-button");
  const meta = header.locator(".trip-header-meta");

  await expect(titleButton).toBeVisible();
  expect(await titleButton.evaluate((element) => getComputedStyle(element).fontSize)).toBe("24px");
  expect(await titleButton.evaluate((element) => getComputedStyle(element).fontWeight)).toBe("500");
  expect(await meta.evaluate((element) => getComputedStyle(element).fontWeight)).toBe("500");
  expect(await header.evaluate((element) => getComputedStyle(element).padding)).toBe("14px 10px 8px");
  expect(await header.evaluate((element) => getComputedStyle(element).flexShrink)).toBe("0");
  expect(await header.evaluate((element) => getComputedStyle(element, "::after").backdropFilter)).toBe("none");
  expect(await header.evaluate((element) => getComputedStyle(element, "::after").backgroundImage)).toContain("linear-gradient");
  expect(await header.locator(".trip-header-main").evaluate((element) => getComputedStyle(element).gap)).toBe("2px");

  const headerBeforeDenseBoard = await header.boundingBox();
  const denseBoardMetrics = await page.evaluate(() => {
    const activeDay = document.querySelector(".timeline-day-column.active");
    const card = activeDay?.querySelector(".timeline-flow-entry");
    if (!activeDay || !card) return null;
    const scrollHeightBefore = activeDay.scrollHeight;
    for (let index = 0; index < 24; index += 1) activeDay.append(card.cloneNode(true));
    return {
      addedCards: 24,
      scrollHeightAfter: activeDay.scrollHeight,
      scrollHeightBefore,
    };
  });
  const headerAfterDenseBoard = await header.boundingBox();
  expect(denseBoardMetrics).not.toBeNull();
  expect(denseBoardMetrics.addedCards).toBe(24);
  expect(denseBoardMetrics.scrollHeightAfter).toBeGreaterThan(denseBoardMetrics.scrollHeightBefore);
  expect(headerBeforeDenseBoard).not.toBeNull();
  expect(headerAfterDenseBoard).not.toBeNull();
  expect(Math.abs(headerAfterDenseBoard.height - headerBeforeDenseBoard.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(headerAfterDenseBoard.y - headerBeforeDenseBoard.y)).toBeLessThanOrEqual(1);

  await titleButton.click();
  const titleInput = header.locator(".trip-header-title-input");
  await expect(titleInput).toBeVisible();
  expect(await titleInput.evaluate((element) => getComputedStyle(element).fontSize)).toBe("24px");
  expect(await titleInput.evaluate((element) => getComputedStyle(element).fontWeight)).toBe("500");
});

test("Phase 5.8 Timeline confirmation dialogs stay viewport-centered", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/timeline");

  await page.locator('.timeline-item button[title="刪除"]:not([disabled])').first().click();
  const backdrop = page.locator("body > .modal-backdrop");
  const dialog = backdrop.locator('.dialog-card[role="dialog"]');

  await expect(backdrop).toBeVisible();
  await expect(dialog).toBeVisible();

  const metrics = await page.evaluate(() => {
    const backdropElement = document.querySelector("body > .modal-backdrop");
    const dialogElement = backdropElement?.querySelector('.dialog-card[role="dialog"]');
    if (!backdropElement || !dialogElement) return null;
    const backdropRect = backdropElement.getBoundingClientRect();
    const dialogRect = dialogElement.getBoundingClientRect();
    const backdropStyle = getComputedStyle(backdropElement);
    const dialogStyle = getComputedStyle(dialogElement);
    return {
      backdropBackground: backdropStyle.backgroundColor,
      backdropBottom: backdropRect.bottom,
      backdropLeft: backdropRect.left,
      backdropPosition: backdropStyle.position,
      backdropRight: backdropRect.right,
      backdropTop: backdropRect.top,
      dialogBackground: dialogStyle.backgroundColor,
      dialogBorderRadius: dialogStyle.borderRadius,
      dialogCenterX: dialogRect.left + dialogRect.width / 2,
      dialogCenterY: dialogRect.top + dialogRect.height / 2,
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
    };
  });

  expect(metrics).not.toBeNull();
  expect(metrics.backdropPosition).toBe("fixed");
  expect(metrics.backdropBackground).toBe("rgba(24, 32, 28, 0.36)");
  expect(metrics.dialogBackground).toBe("rgb(255, 255, 255)");
  expect(metrics.dialogBorderRadius).toBe("8px");
  expect(Math.abs(metrics.backdropLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(metrics.backdropTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(metrics.backdropRight - metrics.viewportWidth)).toBeLessThanOrEqual(1);
  expect(Math.abs(metrics.backdropBottom - metrics.viewportHeight)).toBeLessThanOrEqual(1);
  expect(Math.abs(metrics.dialogCenterX - metrics.viewportWidth / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(metrics.dialogCenterY - metrics.viewportHeight / 2)).toBeLessThanOrEqual(1);
});

test("Phase 5.8 transport insertion stays centered and triggers from adjacent card edges", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/demo/timeline");

  const zone = page.locator(".transport-insert-zone:not(.tail)").first();
  await expect(zone).toBeVisible();

  const restingMetrics = await zone.evaluate((element) => {
    const entry = element.closest(".timeline-sortable-entry");
    const previousCard = entry?.querySelector(":scope > .timeline-item");
    const nextCard = entry?.nextElementSibling?.querySelector(":scope > .timeline-item");
    if (!previousCard || !nextCard) return null;
    const previousRect = previousCard.getBoundingClientRect();
    const nextRect = nextCard.getBoundingClientRect();
    const zoneRect = element.getBoundingClientRect();
    return {
      nextTop: nextRect.top,
      previousBottom: previousRect.bottom,
      zoneHeight: zoneRect.height,
      zoneWidth: zoneRect.width,
      previousWidth: previousRect.width,
    };
  });

  expect(restingMetrics).not.toBeNull();
  expect(Math.abs(restingMetrics.zoneHeight - 4)).toBeLessThanOrEqual(1);
  expect(Math.abs(restingMetrics.nextTop - restingMetrics.previousBottom - 4)).toBeLessThanOrEqual(1);
  expect(Math.abs(restingMetrics.zoneWidth - restingMetrics.previousWidth)).toBeLessThanOrEqual(1);

  const upperEdgeTarget = await zone.evaluate((element) => {
    const entry = element.closest(".timeline-sortable-entry");
    const previousCard = entry?.querySelector(":scope > .timeline-item");
    if (!previousCard) return null;
    const cardRect = previousCard.getBoundingClientRect();
    const zoneRect = element.getBoundingClientRect();
    return { x: zoneRect.left + zoneRect.width / 2, y: cardRect.bottom - 3 };
  });
  expect(upperEdgeTarget).not.toBeNull();
  await page.mouse.move(upperEdgeTarget.x, upperEdgeTarget.y);
  await expect.poll(async () => (await zone.boundingBox())?.height ?? 0).toBeCloseTo(22, 0);

  const expandedMetrics = await zone.evaluate((element) => {
    const entry = element.closest(".timeline-sortable-entry");
    const previousCard = entry?.querySelector(":scope > .timeline-item");
    const nextCard = entry?.nextElementSibling?.querySelector(":scope > .timeline-item");
    const timeText = previousCard?.querySelector(".time-block > span:first-child");
    const icon = element.querySelector(".transport-insert-icon");
    const line = element.querySelector(".transport-insert-line");
    if (!previousCard || !nextCard || !timeText || !icon || !line) return null;
    const previousRect = previousCard.getBoundingClientRect();
    const nextRect = nextCard.getBoundingClientRect();
    const timeRect = timeText.getBoundingClientRect();
    const iconRect = icon.getBoundingClientRect();
    const lineRect = line.getBoundingClientRect();
    const zoneRect = element.getBoundingClientRect();
    const ghostStyle = getComputedStyle(element, "::before");
    const zoneStyle = getComputedStyle(element);
    return {
      contentStartOffset: iconRect.left - timeRect.left,
      gapCenter: previousRect.bottom + (nextRect.top - previousRect.bottom) / 2,
      ghostBackground: ghostStyle.backgroundColor,
      ghostBorderWidth: ghostStyle.borderTopWidth,
      ghostBottom: ghostStyle.bottom,
      ghostBoxShadow: ghostStyle.boxShadow,
      ghostOpacity: ghostStyle.opacity,
      ghostTop: ghostStyle.top,
      lineCenter: lineRect.top + lineRect.height / 2,
      nextTop: nextRect.top,
      previousBottom: previousRect.bottom,
      zoneCenter: zoneRect.top + zoneRect.height / 2,
      zoneHeight: zoneRect.height,
      zoneWidth: zoneRect.width,
      previousWidth: previousRect.width,
      rightPadding: zoneStyle.paddingRight,
    };
  });

  expect(expandedMetrics).not.toBeNull();
  expect(Math.abs(expandedMetrics.zoneHeight - 22)).toBeLessThanOrEqual(1);
  expect(Math.abs(expandedMetrics.nextTop - expandedMetrics.previousBottom - 22)).toBeLessThanOrEqual(1);
  expect(Math.abs(expandedMetrics.zoneCenter - expandedMetrics.gapCenter)).toBeLessThanOrEqual(1);
  expect(expandedMetrics.lineCenter - expandedMetrics.gapCenter).toBeGreaterThanOrEqual(0.5);
  expect(expandedMetrics.lineCenter - expandedMetrics.gapCenter).toBeLessThanOrEqual(1.5);
  expect(Math.abs(expandedMetrics.zoneWidth - expandedMetrics.previousWidth)).toBeLessThanOrEqual(1);
  expect(Math.abs(expandedMetrics.contentStartOffset)).toBeLessThanOrEqual(4);
  expect(expandedMetrics.ghostBackground).toBe("rgba(36, 43, 38, 0.06)");
  expect(expandedMetrics.ghostBorderWidth).toBe("0px");
  expect(expandedMetrics.ghostTop).toBe("2px");
  expect(expandedMetrics.ghostBottom).toBe("2px");
  expect(expandedMetrics.ghostBoxShadow).toBe("none");
  expect(Number(expandedMetrics.ghostOpacity)).toBeGreaterThan(0.9);
  expect(expandedMetrics.rightPadding).toBe("20px");

  await page.mouse.move(0, 0);
  await expect.poll(async () => (await zone.boundingBox())?.height ?? 0).toBeLessThan(6);

  const lowerEdgeTarget = await zone.evaluate((element) => {
    const entry = element.closest(".timeline-sortable-entry");
    const nextCard = entry?.nextElementSibling?.querySelector(":scope > .timeline-item");
    if (!nextCard) return null;
    const cardRect = nextCard.getBoundingClientRect();
    const zoneRect = element.getBoundingClientRect();
    return { x: zoneRect.left + zoneRect.width / 2, y: cardRect.top + 3 };
  });
  expect(lowerEdgeTarget).not.toBeNull();
  await page.mouse.move(lowerEdgeTarget.x, lowerEdgeTarget.y);
  await expect.poll(async () => (await zone.boundingBox())?.height ?? 0).toBeCloseTo(22, 0);
});

test("app shell loads without crashing", async ({ page }) => {
  const failures = collectConsoleFailures(page);

  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: /一起把旅程排好|需要 Supabase 設定/ }),
  ).toBeVisible();
  expect(failures).toEqual([]);

});

test("demo timeline renders without authentication", async ({ page }) => {
  const failures = collectConsoleFailures(page);

  await page.goto("/demo/timeline");

  await expect(page.getByText("Demo Mode 資料不會永久保存。")).toBeVisible();
  await expect(page.getByRole("button", { name: "京都琵琶湖之旅-TEST，目前旅程" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "我的旅程" })).toBeVisible();
  await expect(page.getByText("回到登入", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "平安出國停車場" })).toBeVisible();
  await expect(page.getByRole("button", { name: /隱藏地圖|顯示地圖/ })).toBeVisible();
  expect(failures).toEqual([]);

  await page.getByRole("button", { name: "Return to login" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("Phase 5.9 visit editor keeps the compact layout and normalizes linked time input", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/demo/timeline");

  const firstVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  await firstVisit.click();
  await firstVisit.getByTitle("編輯").click();
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await expect(form.locator(".form-mode-label")).toHaveText("編輯行程");
  await expect(form.locator(".form-mode-label")).toHaveCSS("font-weight", "600");

  await expect(form.locator(".outlined-field > legend")).toHaveText(["類型", "目的地", "開始", "結束", "停留時間"]);
  await expect(form.locator(".visit-note-field .floating-outlined-label")).toHaveText("備註");
  expect(await form.locator(".outlined-field > legend").first().evaluate((legend) => getComputedStyle(legend).fontWeight)).toBe("400");
  const primaryFields = form.locator(".visit-editor-primary-row > .outlined-field");
  const typeBox = await primaryFields.nth(0).boundingBox();
  const destinationBox = await primaryFields.nth(1).boundingBox();
  const typeField = primaryFields.nth(0);
  const typeTrigger = typeField.getByRole("combobox", { name: "類型" });
  const typeControlBox = await typeTrigger.boundingBox();
  const destinationControlBox = await primaryFields.nth(1).locator("input").boundingBox();
  expect(Math.abs(typeBox.y - destinationBox.y)).toBeLessThan(2);
  expect(destinationBox.width).toBeGreaterThan(typeBox.width * 2);
  expect(typeBox.height).toBeCloseTo(42, 0);
  expect(destinationBox.height).toBeCloseTo(42, 0);
  expect(typeControlBox.height).toBeGreaterThan(20);
  expect(destinationControlBox.height).toBeGreaterThan(20);
  await expect(typeField.locator("select")).toHaveCount(0);
  await expect(typeTrigger.locator(".timeline-time-menu-toggle")).toHaveCSS("width", "24px");
  await expect(typeTrigger.locator(".timeline-time-menu-toggle")).toHaveCSS("border-left-width", "0px");
  await expect(typeTrigger.locator(".lucide-chevron-down")).toHaveCount(1);
  await typeTrigger.click();
  const typeMenu = typeField.getByRole("listbox", { name: "類型選項" });
  await expect(typeMenu).toBeVisible();
  await expect(typeMenu.getByRole("option")).toHaveText(["景點", "餐飲", "住宿", "交通", "備註"]);
  await expect(typeMenu.locator(".selected")).toHaveCSS("font-weight", "600");
  const typeScrollbar = await typeMenu.evaluate((menu) => ({
    buttonDisplay: getComputedStyle(menu, "::-webkit-scrollbar-button").display,
    thumbBackground: getComputedStyle(menu, "::-webkit-scrollbar-thumb").backgroundColor,
    width: getComputedStyle(menu, "::-webkit-scrollbar").width,
  }));
  expect(typeScrollbar.width).toBe("4px");
  expect(typeScrollbar.buttonDisplay).toBe("none");
  expect(typeScrollbar.thumbBackground).not.toBe("rgba(0, 0, 0, 0)");
  await typeMenu.getByRole("option", { name: "景點", exact: true }).click();
  await expect(form.locator('input[name="type"]')).toHaveValue("attraction");
  await expect(typeTrigger).toContainText("景點");

  const startField = form.locator('.timeline-segmented-time-field[data-name="start_time"]');
  const endField = form.locator('.timeline-segmented-time-field[data-name="end_time"]');
  const durationField = form.locator(".visit-time-field.duration");
  const startBox = await startField.boundingBox();
  const endBox = await endField.boundingBox();
  const durationBox = await durationField.boundingBox();
  expect(Math.max(startBox.y, endBox.y, durationBox.y) - Math.min(startBox.y, endBox.y, durationBox.y)).toBeLessThanOrEqual(2);
  expect(startBox.height).toBeCloseTo(42, 0);
  expect(endBox.height).toBeCloseTo(42, 0);
  expect(durationBox.height).toBeCloseTo(42, 0);
  await expect(startField.locator(".timeline-time-separator")).toHaveCSS("font-weight", "400");
  await expect(startField.locator(".timeline-time-segments")).toHaveCSS("gap", "normal");
  await expect(startField.locator(".timeline-time-segments")).toHaveCSS("justify-content", "left");
  await expect(startField.locator(".timeline-time-segments")).toHaveCSS("padding-left", "6px");
  await expect(startField.locator(".timeline-time-segment.hour")).toHaveCSS("font-weight", "500");
  await expect(startField.locator(".timeline-time-segment.minute")).toHaveCSS("font-weight", "500");
  await expect(startField.locator(".timeline-time-segment.hour")).toHaveCSS("width", "22px");
  await expect(startField.locator(".timeline-time-segment.hour")).toHaveCSS("height", "22px");
  await expect(startField.locator(".timeline-time-segment.minute")).toHaveCSS("width", "22px");
  await expect(startField.locator(".timeline-time-segment.minute")).toHaveCSS("height", "22px");
  const timeAlignment = await form.locator(".visit-editor-time-row").evaluate((row) => {
    const start = row.querySelector('.timeline-segmented-time-field[data-name="start_time"]')?.getBoundingClientRect();
    const link = row.querySelector(".visit-time-link")?.getBoundingClientRect();
    const separator = row.querySelector(".timeline-time-separator")?.getBoundingClientRect();
    const toggle = row.querySelector(".timeline-time-menu-toggle")?.getBoundingClientRect();
    const toggleIcon = row.querySelector(".timeline-time-menu-toggle svg")?.getBoundingClientRect();
    const durationInput = row.querySelector('.visit-time-field.duration input[name="duration_minutes"]');
    const durationLegend = row.querySelector(".visit-time-field.duration legend");
    const durationInputRect = durationInput?.getBoundingClientRect();
    const durationLegendRect = durationLegend?.getBoundingClientRect();
    const durationInputStyle = durationInput ? getComputedStyle(durationInput) : null;
    const durationLegendStyle = durationLegend ? getComputedStyle(durationLegend) : null;
    return {
      fieldCenter: start ? start.top + start.height / 2 : null,
      linkCenter: link ? link.top + link.height / 2 : null,
      linkWidth: link?.width ?? null,
      separatorCenter: separator ? separator.top + separator.height / 2 : null,
      toggleWidth: toggle?.width ?? null,
      toggleIconOffset: toggle && toggleIcon
        ? toggleIcon.left + toggleIcon.width / 2 - (toggle.left + toggle.width / 2)
        : null,
      toggleRightGap: start && toggle ? start.right - toggle.right : null,
      hourPaddingLeft: getComputedStyle(row.querySelector(".timeline-time-segment.hour")).paddingLeft,
      minutePaddingLeft: getComputedStyle(row.querySelector(".timeline-time-segment.minute")).paddingLeft,
      durationPaddingLeft: durationInputStyle?.paddingLeft ?? null,
      durationTextOffset: durationInputRect && durationLegendRect && durationInputStyle && durationLegendStyle
        ? durationInputRect.left + Number.parseFloat(durationInputStyle.paddingLeft)
          - durationLegendRect.left - Number.parseFloat(durationLegendStyle.paddingLeft)
        : null,
    };
  });
  expect(timeAlignment.linkCenter - timeAlignment.fieldCenter).toBeCloseTo(4, 0);
  expect(timeAlignment.linkWidth).toBeCloseTo(12, 0);
  expect(timeAlignment.separatorCenter - timeAlignment.fieldCenter).toBeCloseTo(1.5, 0);
  expect(timeAlignment.toggleWidth).toBeCloseTo(24, 0);
  expect(Math.abs(timeAlignment.toggleIconOffset)).toBeLessThanOrEqual(0.5);
  expect(timeAlignment.toggleRightGap).toBeCloseTo(1, 0);
  expect(timeAlignment.hourPaddingLeft).toBe("0px");
  expect(timeAlignment.minutePaddingLeft).toBe("0px");
  expect(timeAlignment.durationPaddingLeft).toBe("9px");
  expect(timeAlignment.durationTextOffset).toBeCloseTo(1, 0);

  const startInput = form.locator('input[name="start_time"]');
  await setTimelineTime(form, "start_time", "09:45");
  await expect(startInput).toHaveValue("09:45");
  await startField.locator(".timeline-time-segment.minute").press("ArrowUp");
  await expect(startInput).toHaveValue("09:50");
  await startField.locator(".timeline-time-segment.hour").evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "0957");
    input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
  });
  await expect(startInput).toHaveValue("09:55");

  await startField.locator(".timeline-time-menu-toggle").click();
  const startTimeMenu = startField.locator(".timeline-time-menu");
  await expect(startTimeMenu).toBeVisible();
  const timeScrollbar = await startTimeMenu.evaluate((menu) => ({
    buttonDisplay: getComputedStyle(menu, "::-webkit-scrollbar-button").display,
    thumbBackground: getComputedStyle(menu, "::-webkit-scrollbar-thumb").backgroundColor,
    width: getComputedStyle(menu, "::-webkit-scrollbar").width,
  }));
  expect(timeScrollbar.width).toBe("4px");
  expect(timeScrollbar.buttonDisplay).toBe("none");
  expect(timeScrollbar.thumbBackground).not.toBe("rgba(0, 0, 0, 0)");
  expect(await startField.locator('.timeline-time-menu [role="option"]').count()).toBeGreaterThan(20);
  await startField.locator('.timeline-time-menu [role="option"]', { hasText: "10:00" }).click();
  await expect(startInput).toHaveValue("10:00");

  const durationInput = form.locator('input[name="duration_minutes"]');
  await durationInput.fill("90");
  await durationInput.blur();
  await expect(durationInput).toHaveValue("1小時30分鐘");
  await expect(form.locator('input[name="end_time"]')).toHaveValue("11:30");
  await form.locator(".visit-time-field.duration .timeline-time-menu-toggle").click();
  await expect(form.locator(".visit-time-field.duration .timeline-time-menu")).toBeVisible();
  await form.getByRole("option", { name: "1小時", exact: true }).click();
  await expect(durationInput).toHaveValue("1小時");
  await expect(form.locator('input[name="end_time"]')).toHaveValue("11:00");

  await expect(form.getByRole("button", { name: "更多設定", exact: true })).toBeVisible();
  await expect(form.getByRole("button", { name: "調整點位" })).toHaveCount(0);
  await expect(form.getByRole("button", { name: "搜尋替換" })).toHaveCount(0);
  await expect(form.locator(".visit-maps-link")).toContainText("Google Map");
  await expect(form.locator(".visit-maps-link")).toHaveCSS("border-top-width", "0px");
  await expect(form.locator(".visit-maps-link")).toHaveCSS("min-height", "24px");
  await expect(form.locator(".visit-map-point-title")).toHaveCount(0);
  await expect(form.locator(".visit-map-point-header .lucide-external-link")).toHaveCount(1);
  const visitNote = form.locator(".visit-note-field textarea");
  await expect(visitNote).toHaveAttribute("placeholder", "備註");
  await expect(form.locator(".visit-note-field")).toHaveCSS("height", "62px");
  const noteBox = await visitNote.boundingBox();
  expect(noteBox.height).toBeLessThanOrEqual(60);
  await visitNote.fill("第一行\n第二行\n第三行");
  const threeLineVisitNote = await visitNote.evaluate((textarea) => ({
    height: textarea.getBoundingClientRect().height,
    overflowY: getComputedStyle(textarea).overflowY,
  }));
  expect(threeLineVisitNote.height).toBeGreaterThan(60);
  expect(threeLineVisitNote.height).toBeLessThan(118);
  expect(threeLineVisitNote.overflowY).toBe("hidden");
  await visitNote.fill("第一行\n第二行\n第三行\n第四行\n第五行\n第六行");
  const visitNoteContainment = await form.locator(".visit-note-field").evaluate((field) => {
    const fieldBox = field.getBoundingClientRect();
    const textarea = field.querySelector("textarea");
    const textareaBox = textarea.getBoundingClientRect();
    return {
      bottomDelta: textareaBox.bottom - fieldBox.bottom,
      fieldHeight: fieldBox.height,
      hasOverflow: textarea.scrollHeight > textarea.clientHeight,
      labelTop: field.querySelector(".floating-outlined-label").getBoundingClientRect().top - fieldBox.top,
      overflowY: getComputedStyle(textarea).overflowY,
      textareaHeight: textareaBox.height,
    };
  });
  expect(visitNoteContainment.bottomDelta).toBeLessThanOrEqual(0);
  expect(visitNoteContainment.fieldHeight).toBeLessThanOrEqual(120);
  expect(visitNoteContainment.hasOverflow).toBe(true);
  expect(visitNoteContainment.labelTop).toBeLessThan(0);
  expect(visitNoteContainment.overflowY).toBe("auto");
  expect(visitNoteContainment.textareaHeight).toBe(118);
  await expect(visitNote).toHaveCSS("padding", "8px 8px 8px 12px");
  const visitNoteLabel = form.locator(".visit-note-field .floating-outlined-label");
  await expect(visitNote).not.toHaveValue("");
  await expect(visitNoteLabel).toHaveCSS("font-size", "11px");
  await expect(form.locator('.visit-map-url-editor input[name="map_url"]')).toHaveCount(0);
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  const save = form.getByRole("button", { name: "儲存", exact: true });
  const footerOffset = () => save.evaluate(button => button.getBoundingClientRect().top - button.form.getBoundingClientRect().top);
  const listOffset = await footerOffset();
  await form.getByRole("button", { name: /^地圖點位/ }).click();
  expect(await footerOffset()).toBeCloseTo(listOffset, 0);
  await expect(form.getByRole("button", { name: "調整點位" })).toBeVisible();
  await expect(form.getByRole("button", { name: "搜尋替換" })).toBeVisible();
  await expect(form.getByRole("button", { name: "調整點位" })).toHaveCSS("font-weight", "500");
  await expect(form.getByRole("button", { name: "搜尋替換" })).toHaveCSS("font-weight", "500");
  await expect(form.getByRole("button", { name: "返回更多設定" })).toBeFocused();
  await expect(form.getByRole("navigation", { name: "設定路徑" }).getByRole("heading", { name: "地圖點位" })).toHaveAttribute("aria-current", "page");
  await expect(form.locator(".visit-map-point-actions .lucide-map-pin-pen")).toHaveCount(1);
  await expect(form.locator(".visit-map-point-actions .lucide-search")).toHaveCount(1);
  const mapUrlInput = form.locator('.visit-map-url-editor input[name="map_url"]');
  const mapUrlField = form.locator(".visit-map-url-editor");
  await expect(mapUrlInput).toBeVisible();
  await expect(mapUrlField.locator("legend")).toHaveText("Google Maps URL");
  await expect(mapUrlField.locator("legend")).toHaveCSS("overflow", "visible");
  await expect(mapUrlInput).toHaveAttribute("placeholder", "貼上 Google Maps 連結");
  await mapUrlInput.click();
  await expect(mapUrlField).toHaveCSS("box-shadow", "none");
  const mapUrlBox = await mapUrlField.boundingBox();
  expect(mapUrlBox.height).toBeCloseTo(42, 0);
  await mapUrlInput.fill("https://www.google.com/maps/place/not-a-coordinate");
  await mapUrlInput.blur();
  await expect(mapUrlField).toHaveClass(/invalid/);
  await expect(form.locator(".visit-map-url-error")).toBeVisible();
  const invalidMapUrlBox = await mapUrlField.boundingBox();
  expect(invalidMapUrlBox).toEqual(mapUrlBox);
  await form.getByRole("button", { name: "返回更多設定" }).click();
  await expect(form.getByRole("button", { name: /^地圖點位.*請檢查連結/ })).toBeFocused();
  await form.getByRole("button", { name: /^地圖點位/ }).click();
  await expect(mapUrlInput).toHaveValue("https://www.google.com/maps/place/not-a-coordinate");
  await expect(form.locator(".visit-map-url-error")).toBeVisible();
  await expect(form.getByRole("button", { name: "套用" })).toHaveCount(0);
  expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(failures).toEqual([]);
});

test("Phase 5.9 new visit editor uses the same transparent card controls as the existing editor", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/timeline");

  await addDemoVisitFromMap(page);
  const form = page.locator(".timeline-day-column.active .timeline-add-editor-anchor .item-form");
  await expect(form.locator(".form-mode-label")).toHaveText("新增行程");
  await expect(form.locator(".outlined-field > legend")).toHaveText(["類型", "目的地", "開始", "結束", "停留時間"]);
  const visitNote = form.locator('.visit-note-field textarea[name="description"]');
  const visitNoteLabel = form.locator(".visit-note-field .floating-outlined-label");
  await expect(visitNoteLabel).toHaveText("備註");
  await expect(visitNote).toHaveAttribute("placeholder", "備註");
  await expect(visitNoteLabel).toHaveCSS("font-size", "14px");
  await visitNote.focus();
  await expect(visitNoteLabel).toHaveCSS("font-size", "11px");
  await expect(form.locator(".visit-time-field.duration input")).toBeDisabled();
  await expect(form.locator(".visit-time-field.duration input")).toHaveValue("1小時");

  const visualStyles = await form.evaluate((element) => ({
    marginBottom: getComputedStyle(element).marginBottom,
    destinationBackground: getComputedStyle(element.querySelector('input[name="location_name"]')).backgroundColor,
    typeBackground: getComputedStyle(element.querySelector(".timeline-type-select-trigger")).backgroundColor,
    noteBackground: getComputedStyle(element.querySelector('textarea[name="description"]')).backgroundColor,
    cancelBackground: getComputedStyle(element.querySelector(".item-form-cancel-button")).backgroundColor,
  }));

  expect(visualStyles).toEqual({
    marginBottom: "0px",
    destinationBackground: "rgba(0, 0, 0, 0)",
    typeBackground: "rgba(0, 0, 0, 0)",
    noteBackground: "rgba(0, 0, 0, 0)",
    cancelBackground: "rgba(0, 0, 0, 0)",
  });
  expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(failures).toEqual([]);
});

test("Demo date tabs scroll on drag and still select a date on click", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/timeline");
  const tabs = page.getByRole("navigation", { name: "日期切換" });
  const shell = page.locator(".timeline-top-row .day-tabs-shell");
  const initialDay = await tabs.locator(".day-tab.active").getAttribute("data-day-index");
  await tabs.scrollIntoViewIfNeeded();
  const box = await tabs.boundingBox();
  expect(box).not.toBeNull();

  await expect.poll(() => tabs.evaluate((nav) => nav.scrollWidth - nav.clientWidth)).toBeGreaterThan(0);
  const dragDirection = await tabs.evaluate((nav) => nav.scrollLeft > 0 ? 1 : -1);
  const initialScroll = await tabs.evaluate((nav) => nav.scrollLeft);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dragDirection * 70, y, { steps: 7 });
  await page.mouse.up();
  await expect.poll(() => tabs.evaluate((nav) => nav.scrollLeft)).not.toBe(initialScroll);
  await expect(tabs.locator(".day-tab.active")).toHaveAttribute("data-day-index", initialDay);

  const nextDay = String(Number(initialDay) === 0 ? 1 : 0);
  const nextTab = tabs.locator(`[data-day-index="${nextDay}"]`);
  await nextTab.click();
  await expect(nextTab).toHaveClass(/\bactive\b/);
  await expect(page.locator(`.timeline-day-column.active[data-day-index="${nextDay}"]`)).toHaveCount(1);
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect(shell).toHaveClass(/is-collapsed/);
  await expect(nextTab).toHaveClass(/\bactive\b/);
});

test("demo trip switch resets an out-of-range selected day board", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");

  const daySixTab = page.locator('.day-tab[data-day-index="5"]');
  await expect(daySixTab).toHaveCount(1);
  await daySixTab.click();
  await expect(page.locator('.timeline-day-column.active[data-day-index="5"]')).toHaveCount(1);

  await page.getByRole("button", { name: "A_TEST" }).click();

  await expect(page.getByRole("button", { name: "A_TEST", exact: true })).toBeVisible();
  await expect(page.locator(".day-tab")).toHaveCount(3);
  await expect(page.locator(".day-tab.active")).toHaveCount(1);
  await expect(page.locator(".timeline-day-column.active")).toHaveCount(1);
  await expect(page.locator('.timeline-day-column[data-day-index="5"]')).toHaveCount(0);
  await page.getByRole("button", { name: "收合側欄", exact: true }).click();
  await page.getByRole("button", { name: "我的旅程", exact: true }).click();
  await expect(page.locator("#demo-sidebar-trips-flyout")).toBeVisible();
  await expect(page.getByRole("button", { name: "Demo 模式不支援新增旅程", exact: true })).toBeDisabled();
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
  await page.getByRole("button", { name: "Return to login", exact: true }).click();
  await expect(page).toHaveURL("/");
});

test("Phase 5.8 Timeline visits focus first and transport cards expand immediately", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/timeline");

  const firstVisit = page.locator(".timeline-day-column.active .timeline-item").first();
  await firstVisit.click();
  await expect(firstVisit).toHaveClass(/focused/);
  await expect(firstVisit).not.toHaveClass(/expanded/);

  await firstVisit.click();
  await expect(firstVisit).toHaveClass(/focused/);
  await expect(firstVisit).toHaveClass(/expanded/);

  const markers = page.locator(".static-map-marker");
  expect(await markers.count()).toBeGreaterThan(1);
  const marker = markers.nth(1);
  const markerLabel = await marker.getAttribute("aria-label");
  await marker.evaluate((button) => button.click());
  await expect(marker).toHaveClass(/\bfocused\b/);
  await expect(firstVisit).not.toHaveClass(/focused/);
  await expect(firstVisit).not.toHaveClass(/expanded/);
  const focusedVisit = page.locator(".timeline-day-column.active .timeline-item.focused");
  await expect(focusedVisit).toHaveCount(1);
  await expect(focusedVisit).toContainText(markerLabel);
  await expect(page.locator(".timeline-day-column.active .timeline-item.expanded")).toHaveCount(0);

  const firstTransport = page.locator(".timeline-day-column.active .transport-card").first();
  const transportLabel = firstTransport.locator(".transport-label");
  await transportLabel.click();
  await expect(firstTransport).toHaveClass(/focused/);
  await expect(firstTransport).toHaveClass(/expanded/);

  await transportLabel.click();
  await expect(firstTransport).toHaveClass(/focused/);
  await expect(firstTransport).not.toHaveClass(/expanded/);

  await firstTransport.press("Enter");
  await expect(firstTransport).toHaveClass(/expanded/);
  await firstTransport.press("Space");
  await expect(firstTransport).not.toHaveClass(/expanded/);

  const routePanel = page.locator(".side-panels > .route-panel");
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect(routePanel).toHaveCount(0);
  await expect(firstTransport).toHaveClass(/\bfocused\b/);

  await page.locator('.day-tab[data-day-index="1"]').click();
  await expect(page.locator('.timeline-day-column.active[data-day-index="1"]')).toHaveCount(1);
  await expect(page.locator(".timeline-day-column.active .focused")).toHaveCount(0);
  await expect(page.locator(".timeline-day-column.active .expanded")).toHaveCount(0);

  await page.getByRole("button", { name: "顯示地圖", exact: true }).click();
  await expect(routePanel).toBeVisible();
  await expect(markers.first()).toBeVisible();
  await expect(routePanel.locator(".focused, .route-stop-transport-endpoint")).toHaveCount(0);

  await page.locator('.day-tab[data-day-index="0"]').click();
  await expect(page.locator('.timeline-day-column.active[data-day-index="0"]')).toHaveCount(1);
  await expect(page.locator(".timeline-day-column.active .focused")).toHaveCount(0);
  await expect(page.locator(".timeline-day-column.active .expanded")).toHaveCount(0);
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("opening and leaving an untouched backup does not block saving the main itinerary", async ({ page }) => {
  await page.goto("/demo/timeline");
  const visit = page.locator("article.timeline-item").filter({ has: page.getByRole("heading", { name: "八坂神社", exact: true }) });
  await visit.getByTitle("編輯", { exact: true }).click();
  const form = page.locator(".timeline-day-column.active .item-form");
  await form.getByRole("textbox", { name: "備註", exact: true }).fill("保留主行程備註");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await form.getByRole("button", { name: /建立備案/ }).click();
  await expect(form.getByRole("textbox", { name: "備案目的地" })).toHaveValue("");
  await form.getByRole("button", { name: "返回主行程" }).click();
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(visit).toContainText("保留主行程備註");
  await expect(visit.locator(".item-meta")).not.toContainText("備案");
});

test("visit editor stages alternative changes and saves them with the main itinerary", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/demo/timeline");

  let visit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  await visit.click();
  await visit.click();
  const unavailableFlip = visit.getByRole("button", { name: "尚未建立備案" });
  await expect(unavailableFlip).toBeDisabled();
  await expect(visit.locator(".item-expanded-alternative")).toHaveCount(0);
  await expect(visit).not.toContainText("點擊右下角翻卡建立備案");

  await visit.getByTitle("編輯").click();
  let form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await form.locator('input[name="location_name"]').fill("主行程 E");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await expect(form.locator(".visit-settings-row strong")).toHaveText(["地圖點位", "關聯住宿", "備案"]);
  await form.getByRole("button", { name: "建立備案" }).click();

  await expect(form.locator(".form-mode-label")).toHaveText("新增備案");
  await expect(form.locator(".alternative-origin-label")).toHaveText("原行程：主行程 E");
  await expect(form.locator(".visit-editor-time-row")).toHaveCount(0);
  await expect(form.getByRole("button", { name: "儲存備案" })).toHaveCount(0);
  await expect(form.getByRole("button", { name: "刪除備案" })).toHaveCount(0);
  await expect(form.locator(".alternative-editor-actions button")).toHaveText(["返回主行程"]);
  await expect(form.locator(".alternative-editor-return-button .lucide-chevron-left")).toHaveCount(1);
  await expect(form.locator(".alternative-editor-return-button")).toHaveCSS("min-height", "36px");
  await expect(form.locator(".alternative-editor-return-button")).toHaveCSS("font-weight", "500");
  await expect(form.locator(".alternative-editor-return-button")).toHaveCSS("background-color", "rgb(232, 240, 235)");
  await form.getByRole("textbox", { name: "備案目的地" }).fill("捨棄的備案");
  await expect(form.locator(".alternative-editor-actions button")).toHaveText(["刪除並返回", "儲存並返回"]);
  await form.getByRole("button", { name: "刪除並返回" }).click();
  await expect(form.locator(".form-mode-label")).toHaveText("編輯行程");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await form.getByRole("button", { name: "建立備案" }).click();
  await expect(form.getByRole("textbox", { name: "備案目的地" })).toHaveValue("");
  await form.getByRole("textbox", { name: "備案目的地" }).fill("備案 F");
  await form.getByRole("textbox", { name: "備註" }).fill("備案草稿備註");
  await expect(form.getByRole("button", { name: "更改地點" })).toHaveCount(0);
  await expect(form.getByText("地圖點位", { exact: true })).toBeVisible();
  await expect(form.getByRole("button", { name: "調整點位" })).toBeVisible();
  await expect(form.getByRole("button", { name: "搜尋替換" })).toBeVisible();
  await form.getByRole("button", { name: "儲存並返回" }).click();

  await expect(form.locator(".form-mode-label")).toHaveText("編輯行程");
  await expect(form.locator('input[name="location_name"]')).toHaveValue("主行程 E");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await expect(form.getByRole("button", { name: /^備案/ })).toContainText(/・ 備案 F$/);
  await expect(form.getByRole("button", { name: "刪除備案" })).toHaveCount(0);
  await form.getByRole("button", { name: /^備案/ }).click();
  await expect(form.locator(".form-mode-label")).toHaveText("新增備案");
  await expect(form.getByRole("textbox", { name: "備案目的地" })).toHaveValue("備案 F");
  await form.getByRole("textbox", { name: "Google Maps URL" }).fill("https://www.google.com/maps/place/not-a-coordinate");
  await form.getByRole("button", { name: "儲存並返回" }).click();
  await expect(form.locator(".form-mode-label")).toHaveText("編輯行程");
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(form.locator(".form-mode-label")).toHaveText("新增備案");
  await expect(form.getByRole("textbox", { name: "備案目的地" })).toHaveValue("備案 F");
  await expect(form.locator(".visit-map-url-error")).toBeVisible();
  await form.getByRole("textbox", { name: "Google Maps URL" }).fill("https://www.google.com/maps?q=25.033,121.5654");
  await form.getByRole("button", { name: "儲存並返回" }).click();
  await expect(form.locator('input[name="location_name"]')).toHaveValue("主行程 E");
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(form).toHaveCount(0);

  visit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "主行程 E" }) });
  await expect(visit.locator(".item-meta .pill", { hasText: "備案" })).toBeVisible();
  await expect(visit).toHaveClass(/expanded/);
  const expandedDetails = visit.locator(".item-expanded-content");
  const budgetList = expandedDetails.locator(".linked-budget-list");
  const budgetHeading = budgetList.locator(".item-expanded-budget-heading");
  const budgetTitle = budgetHeading.locator("strong");
  const budgetContent = budgetList.locator(".item-expanded-budget-content");
  const emptyBudgetTag = budgetContent.locator(".muted-text");
  const alternativeBlock = expandedDetails.locator(".item-expanded-alternative");
  const alternativeHeading = alternativeBlock.locator(".item-expanded-alternative-heading");
  const alternativeContent = alternativeBlock.locator(".item-expanded-alternative-content");
  const alternativeSummary = alternativeBlock.locator(".item-expanded-alternative-summary");
  const detailNote = expandedDetails.locator(".item-detail-note");
  const expandedMapLink = expandedDetails.getByRole("link", { name: "Google Map" });
  await expect(budgetTitle).toHaveText("預算");
  await expect(budgetTitle).toHaveCSS("font-size", "14px");
  await expect(budgetTitle).toHaveCSS("font-weight", "400");
  await expect(budgetTitle).toHaveCSS("padding-left", "0px");
  await expect(budgetHeading.locator(".lucide-wallet")).toHaveCount(1);
  await expect(budgetHeading.locator(".lucide-wallet")).toHaveCSS("width", "16px");
  await expect(budgetContent.locator(".item-expanded-section-divider")).toBeHidden();
  await expect(budgetList).toHaveCSS("margin-top", "0px");
  await expect(emptyBudgetTag).toHaveText("尚未連動預算");
  await expect(emptyBudgetTag).toHaveClass(/pill/);
  await expect(emptyBudgetTag).toHaveCSS("font-size", "12px");
  await expect(emptyBudgetTag).toHaveCSS("font-weight", "500");
  await expect(alternativeHeading).toContainText("備案");
  await expect(alternativeHeading).toHaveCSS("font-size", "14px");
  await expect(alternativeHeading).toHaveCSS("font-weight", "400");
  await expect(alternativeHeading.locator(".lucide-files")).toHaveCount(1);
  await expect(alternativeHeading.locator(".lucide-files")).toHaveCSS("width", "16px");
  await expect(alternativeBlock.locator(".item-expanded-section-divider")).toHaveCount(1);
  await expect(alternativeSummary).toContainText("交通・備案 F");
  await expect(alternativeSummary).toHaveCSS("height", "24px");
  await expect(alternativeSummary).toHaveCSS("font-weight", "400");
  await expect(alternativeSummary).toHaveCSS("border-top-width", "0px");
  await expect(alternativeBlock).toHaveCSS("margin-top", "8px");
  await expect(detailNote).toHaveCSS("font-weight", "400");
  await expect(detailNote).toHaveCSS("font-size", "13px");
  await expect(alternativeSummary.locator(".lucide-chevron-right")).toHaveCount(0);
  await expect(alternativeSummary.getByRole("button")).toHaveCount(0);
  await expect(alternativeSummary.getByRole("button", { name: "刪除備案" })).toHaveCount(0);
  await expect(expandedMapLink).toHaveClass(/ghost-button.*visit-maps-link/);
  await expect(expandedMapLink).toHaveCSS("min-height", "24px");
  await expect(expandedMapLink).toHaveCSS("border-top-width", "0px");
  await expect(expandedMapLink).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(expandedMapLink).toHaveCSS("font-size", "11px");
  await expect(expandedMapLink).toHaveCSS("font-weight", "500");
  await expect(expandedMapLink).toHaveCSS("padding-left", "6px");
  await expect(expandedMapLink).toHaveCSS("padding-right", "6px");
  await expect(expandedMapLink).toHaveCSS("margin-left", "-6px");
  await expect(expandedMapLink).toHaveCSS("margin-top", "12px");
  await expect(expandedMapLink.locator(".lucide-external-link")).toHaveCount(1);
  const expandedBox = await expandedDetails.boundingBox();
  const itemDetailsBox = await expandedDetails.locator(".item-details").boundingBox();
  const budgetHeadingBox = await budgetHeading.boundingBox();
  const budgetContentBox = await budgetContent.boundingBox();
  const budgetTagBox = await emptyBudgetTag.boundingBox();
  const alternativeBlockBox = await alternativeBlock.boundingBox();
  const alternativeHeadingBox = await alternativeHeading.boundingBox();
  const alternativeBox = await alternativeSummary.boundingBox();
  const flipBox = await visit.locator(".alternative-flip-button").boundingBox();
  const mapLinkBox = await expandedMapLink.boundingBox();
  const detailsInset = 16;
  await expect(expandedDetails).toHaveCSS("padding-left", `${detailsInset}px`);
  await expect(expandedDetails).toHaveCSS("padding-right", `${detailsInset}px`);
  const detailsWidth = expandedBox.width - 2 * detailsInset;
  expect(budgetTagBox.width).toBeLessThan(detailsWidth);
  expect(budgetContentBox.x).toBeGreaterThan(budgetHeadingBox.x + budgetHeadingBox.width);
  expect(Math.abs(budgetContentBox.y - budgetHeadingBox.y)).toBeLessThanOrEqual(5);
  expect(alternativeBlockBox.width).toBeCloseTo(detailsWidth, 0);
  expect(alternativeBox.x).toBeGreaterThan(alternativeHeadingBox.x + alternativeHeadingBox.width);
  expect(Math.abs(alternativeBox.y - alternativeHeadingBox.y)).toBeLessThanOrEqual(5);
  expect(alternativeBox.x + alternativeBox.width).toBeLessThanOrEqual(flipBox.x - 4);
  expect(mapLinkBox.y).toBeGreaterThan(alternativeBox.y + alternativeBox.height);
  expect(Math.abs(mapLinkBox.x + 6 - itemDetailsBox.x)).toBeLessThanOrEqual(1);
  await budgetList.evaluate((element) => { element.style.width = "180px"; });
  const wrappedBudgetHeadingBox = await budgetHeading.boundingBox();
  const wrappedBudgetContentBox = await budgetContent.boundingBox();
  expect(wrappedBudgetContentBox.y).toBeGreaterThan(wrappedBudgetHeadingBox.y);
  await budgetList.evaluate((element) => { element.style.width = ""; });
  await alternativeBlock.evaluate((element) => { element.style.width = "120px"; });
  const wrappedAlternativeHeadingBox = await alternativeHeading.boundingBox();
  const wrappedAlternativeContentBox = await alternativeContent.boundingBox();
  expect(wrappedAlternativeContentBox.y).toBeGreaterThan(wrappedAlternativeHeadingBox.y);
  await alternativeBlock.evaluate((element) => { element.style.width = ""; });
  await visit.getByTitle("編輯").click();
  form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await form.getByRole("button", { name: /^備案/ }).click();
  await expect(form.locator(".form-mode-label")).toHaveText("編輯備案");
  const editorDeleteButton = form.getByRole("button", { name: "刪除備案" });
  const editorReturnButton = form.getByRole("button", { name: "返回主行程" });
  await expect(editorDeleteButton).toHaveClass(/danger/);
  await expect(editorDeleteButton).toHaveCSS("min-height", "36px");
  await expect(editorDeleteButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(editorReturnButton).toHaveCSS("background-color", "rgb(232, 240, 235)");
  expect((await editorDeleteButton.boundingBox()).x).toBeLessThan((await editorReturnButton.boundingBox()).x);
  await form.getByRole("button", { name: "刪除備案" }).click();
  const alternativeDeleteDialog = page.getByRole("dialog", { name: "確認刪除備案？" });
  await expect(alternativeDeleteDialog).toBeVisible();
  await alternativeDeleteDialog.getByRole("button", { name: "刪除備案" }).click();
  await expect(form.locator(".form-mode-label")).toHaveText("編輯行程");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await expect(form.getByRole("button", { name: "建立備案" })).toBeVisible();
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(form).toHaveCount(0);

  visit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "主行程 E" }) });
  await expect(visit.locator(".item-meta .pill", { hasText: "備案" })).toHaveCount(0);
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("alternative switch preserves slot order, time, transports, and Fixed protection", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);
  await page.goto("/demo/timeline");

  let visit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  const itemId = await visit.getAttribute("data-timeline-item-id");
  const slot = page.locator(`.timeline-item[data-timeline-item-id="${itemId}"]`);
  const originalSequence = await slot.locator(".destination-sequence-badge").innerText();
  const originalTime = await slot.locator(".time-block").innerText();
  const originalTransports = await page.locator(".timeline-day-column.active .transport-card").allTextContents();

  await visit.click();
  await visit.getByTitle("編輯").click();
  let form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await form.getByRole("button", { name: "更多設定", exact: true }).click();
  await form.getByRole("button", { name: "建立備案" }).click();
  await form.getByRole("textbox", { name: "備案目的地" }).fill("備案停車場");
  await form.getByRole("textbox", { name: "備註" }).fill("原子交換測試");
  await form.getByRole("button", { name: "儲存並返回" }).click();
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(form).toHaveCount(0);

  await slot.click();
  await expect(slot.getByRole("button", { name: "切換原行程與備案" })).toBeVisible();
  await slot.getByRole("button", { name: "切換原行程與備案" }).click();
  await expect(slot.getByRole("heading", { name: "備案停車場" })).toBeVisible();
  await expect(slot.locator(".destination-sequence-badge")).toHaveText(originalSequence, { useInnerText: true });
  expect(await slot.locator(".time-block").innerText()).toBe(originalTime);
  await expect(page.locator(".timeline-day-column.active .transport-card")).toHaveText(originalTransports);

  await slot.getByRole("button", { name: "切換原行程與備案" }).click();
  await expect(slot.getByRole("heading", { name: "平安出國停車場" })).toBeVisible();
  await expect(slot.locator(".destination-sequence-badge")).toHaveText(originalSequence, { useInnerText: true });
  expect(await slot.locator(".time-block").innerText()).toBe(originalTime);

  await slot.getByTitle("鎖定").click();
  await expect(slot).toHaveClass(/fixed/);
  await expect(slot.getByRole("button", { name: "切換原行程與備案" })).toHaveCount(0);
  await slot.getByTitle("解鎖").click();
  await expect(slot).not.toHaveClass(/fixed/);
  await expect(slot.getByRole("button", { name: "切換原行程與備案" })).toBeVisible();

  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("transport editor uses compact floating fields and preserves exact minute input", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");

  const navigationActions = page.locator(".timeline-day-column.active .transport-card .transport-navigation-button");
  expect(await navigationActions.count()).toBeGreaterThan(0);
  await expect(navigationActions.first()).toBeDisabled();
  await expect(navigationActions.first()).not.toHaveAttribute("href", /google\.com\/maps\/dir/);

  const existingTransport = page.locator(".timeline-day-column.active .transport-card").first();
  await existingTransport.click();
  const expandedNote = existingTransport.locator(".transport-card-details .transport-note-detail");
  const transportBudgetList = existingTransport.locator(".transport-card-details .linked-budget-list");
  const transportBudgetHeading = transportBudgetList.locator(".item-expanded-budget-heading");
  const transportBudgetContent = transportBudgetList.locator(".item-expanded-budget-content");
  await expect(transportBudgetHeading).toContainText("支出");
  await expect(transportBudgetHeading.locator(".lucide-wallet")).toHaveCount(1);
  await expect(transportBudgetHeading).toHaveCSS("font-weight", "400");
  await expect(transportBudgetList).toHaveCSS("flex-wrap", "wrap");
  await expect(transportBudgetList).toHaveCSS("margin-top", "8px");
  const transportNoteBox = await expandedNote.boundingBox();
  const transportBudgetBox = await transportBudgetList.boundingBox();
  const transportBudgetHeadingBox = await transportBudgetHeading.boundingBox();
  const transportBudgetContentBox = await transportBudgetContent.boundingBox();
  expect(transportBudgetBox.y).toBeGreaterThan(transportNoteBox.y + transportNoteBox.height);
  // Populated Kyoto budget titles may wrap as one group in the narrow card;
  // the old empty placeholder always fit beside the heading.
  const inlineBudget = transportBudgetContentBox.x > transportBudgetHeadingBox.x + transportBudgetHeadingBox.width;
  if (!inlineBudget) expect(transportBudgetContentBox.y).toBeGreaterThanOrEqual(transportBudgetHeadingBox.y + transportBudgetHeadingBox.height);
  expect(transportBudgetContentBox.x + transportBudgetContentBox.width).toBeLessThanOrEqual(transportBudgetBox.x + transportBudgetBox.width + 1);
  const expandedScrollbar = await expandedNote.evaluate((noteDetail) => ({
    buttonDisplay: getComputedStyle(noteDetail, "::-webkit-scrollbar-button").display,
    thumbBackground: getComputedStyle(noteDetail, "::-webkit-scrollbar-thumb").backgroundColor,
    width: getComputedStyle(noteDetail, "::-webkit-scrollbar").width,
  }));
  expect(expandedScrollbar.width).toBe("4px");
  expect(expandedScrollbar.buttonDisplay).toBe("none");
  expect(expandedScrollbar.thumbBackground).not.toBe("rgba(0, 0, 0, 0)");
  await existingTransport.getByTitle("編輯").click();
  await expect(page.locator(".transport-editor-form .outlined-field > legend")).toHaveText(["交通類別", "交通時間"]);
  await expect(page.locator(".transport-editor-form .floating-outlined-label")).toHaveText(["交通名稱", "備註"]);
  await page.locator(".transport-editor-form").getByRole("button", { name: "取消" }).click();

  await page.getByRole("button", { name: "新增交通資訊" }).first().click();
  const form = page.locator(".transport-editor-form");
  const category = form.locator('input[type="hidden"][name="transport_category"]');
  const categoryField = form.locator(".transport-category-field");
  const categoryTrigger = categoryField.getByRole("combobox", { name: "交通類別" });
  const duration = form.locator('input[name="transport_duration_minutes"]');
  const name = form.locator('input[name="transport_name"]');
  const note = form.locator('textarea[name="transport_note"]');

  await expect(form.locator(".outlined-field > legend")).toHaveText(["交通類別", "交通時間"]);
  await expect(form.locator(".floating-outlined-label")).toHaveText(["交通名稱", "備註"]);
  await expect(category).toHaveAttribute("required", "");
  await expect(categoryField.locator("select")).toHaveCount(0);
  await expect(categoryTrigger.locator(".timeline-time-menu-toggle")).toHaveCSS("width", "24px");
  await expect(categoryTrigger.locator(".lucide-chevron-down")).toHaveCount(1);
  await categoryTrigger.click();
  const categoryMenu = categoryField.getByRole("listbox", { name: "交通類別選項" });
  await expect(categoryMenu).toBeVisible();
  await expect(categoryMenu.getByRole("option")).toHaveText(["JR", "電車", "公車", "步行", "自駕", "計程車", "渡輪", "飛機", "其他"]);
  await categoryMenu.getByRole("option", { name: "電車", exact: true }).click();
  await expect(category).toHaveValue("train");
  await categoryTrigger.click();
  await expect(categoryMenu).toBeVisible();
  await duration.click();
  await expect(categoryMenu).toHaveCount(0);
  await expect(categoryTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(duration).toHaveAttribute("required", "");
  await expect(name).not.toHaveAttribute("required", "");
  await expect(name).toHaveValue("");
  await expect(name).toHaveAttribute("placeholder", "交通名稱");
  await expect(note).toHaveAttribute("placeholder", "備註");
  await expect(note).toHaveAttribute("rows", "2");
  await expect(form).toHaveCSS("min-height", "0px");
  await expect(form.locator(".transport-editor-edit-mode")).toHaveCSS("min-height", "0px");
  expect((await form.boundingBox()).height).toBeLessThan(380);
  await expect(form.locator(".transport-editor-note-field")).toHaveCSS("height", "62px");
  expect((await note.boundingBox()).height).toBeLessThanOrEqual(60);
  const noteScrollbar = await note.evaluate((textarea) => ({
    buttonDisplay: getComputedStyle(textarea, "::-webkit-scrollbar-button").display,
    thumbBackground: getComputedStyle(textarea, "::-webkit-scrollbar-thumb").backgroundColor,
    width: getComputedStyle(textarea, "::-webkit-scrollbar").width,
  }));
  expect(noteScrollbar.width).toBe("4px");
  expect(noteScrollbar.buttonDisplay).toBe("none");
  expect(noteScrollbar.thumbBackground).not.toBe("rgba(0, 0, 0, 0)");
  await expect(note).toHaveCSS("padding", "8px 8px 8px 12px");
  await note.fill("第一行\n第二行\n第三行");
  const threeLineTransportNote = await note.evaluate((textarea) => ({
    height: textarea.getBoundingClientRect().height,
    overflowY: getComputedStyle(textarea).overflowY,
  }));
  expect(threeLineTransportNote.height).toBeGreaterThan(60);
  expect(threeLineTransportNote.height).toBeLessThan(118);
  expect(threeLineTransportNote.overflowY).toBe("hidden");
  await note.fill("第一行\n第二行\n第三行\n第四行\n第五行\n第六行");
  const overflowingTransportNote = await note.evaluate((textarea) => ({
    height: textarea.getBoundingClientRect().height,
    hasOverflow: textarea.scrollHeight > textarea.clientHeight,
    overflowY: getComputedStyle(textarea).overflowY,
  }));
  expect(overflowingTransportNote.height).toBe(118);
  expect(overflowingTransportNote.hasOverflow).toBe(true);
  expect(overflowingTransportNote.overflowY).toBe("auto");
  await note.fill("");

  const nameFloatingLabel = form.locator(".transport-editor-name-field .floating-outlined-label");
  await expect(form.locator(".transport-editor-name-field")).toHaveCSS("height", "36px");
  await expect(name).toHaveCSS("padding-left", "12px");
  await expect(nameFloatingLabel).toHaveCSS("font-size", "14px");
  await name.focus();
  await expect(nameFloatingLabel).toHaveCSS("font-size", "11px");
  await note.focus();
  await expect(form.locator(".transport-editor-note-field .floating-outlined-label")).toHaveCSS("font-size", "11px");
  await expect(form.locator(".transport-duration-field .timeline-time-menu-toggle")).toHaveCount(0);
  expect(await form.locator(".transport-editor-route-row").evaluate((row) =>
    Array.from(row.children).map((child) => child.classList.contains("transport-editor-navigation-button") ? "navigation" : child.tagName),
  )).toEqual(["FIELDSET", "FIELDSET", "navigation"]);
  const navigationButton = form.locator(".transport-editor-navigation-button");
  await expect(navigationButton).toHaveCSS("width", "36px");
  await expect(navigationButton).toHaveCSS("height", "36px");
  const routeAlignment = await form.locator(".transport-editor-route-row").evaluate((row) => {
    const durationField = row.querySelector(".transport-duration-field").getBoundingClientRect();
    const navigation = row.querySelector(".transport-editor-navigation-button").getBoundingClientRect();
    return { bottomDelta: Math.abs(durationField.bottom - navigation.bottom) };
  });
  expect(routeAlignment.bottomDelta).toBeLessThanOrEqual(1);

  await form.getByRole("button", { name: "保存" }).click();
  await expect(form).toBeVisible();
  expect(await duration.evaluate((input) => input.validity.valueMissing)).toBe(true);

  await duration.fill("12");
  await duration.press("ArrowDown");
  await expect(duration).toHaveValue("7");
  await duration.press("ArrowUp");
  await duration.press("ArrowUp");
  await expect(duration).toHaveValue("17");
  await duration.fill("57");
  await duration.evaluate((input) => input.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 })));
  await expect(duration).toHaveValue("1 小時 2 分鐘");
  await duration.evaluate((input) => input.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 100 })));
  await expect(duration).toHaveValue("57 分鐘");

  await duration.fill("9");
  await name.click();
  await expect(duration).toHaveValue("9 分鐘");
  await duration.fill("60");
  await name.click();
  await expect(duration).toHaveValue("1 小時");
  await duration.fill("72");
  await name.click();
  await expect(duration).toHaveValue("1 小時 12 分鐘");
  await duration.fill("12");
  await name.click();
  await form.getByRole("button", { name: "保存" }).click();

  const fallbackTitle = page.getByText("電車・12 分鐘", { exact: true });
  await expect(fallbackTitle).toBeVisible();
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("timeline time rounding covers zero and exact five-minute boundaries", () => {
  const previousEnd = 10 * 60;
  expect([0, 1, 15, 17, 23].map((duration) => roundMinutesUpToStep(previousEnd + duration))).toEqual([
    10 * 60,
    10 * 60 + 5,
    10 * 60 + 15,
    10 * 60 + 20,
    10 * 60 + 25,
  ]);
});

test("demo timeline exposes dnd-kit visit drag handles without native card dragging", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");

  const source = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  const target = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "關西機場" }) });
  await expect(source).toHaveCount(1);
  await expect(target).toHaveCount(1);

  await source.click();
  await source.getByTitle("編輯").click();
  await expect(page.locator('.timeline-item .timeline-card-leading[data-drag-handle="true"]')).toHaveCount(0);
  await page.locator(".item-form").getByRole("button", { name: "取消" }).click();
  const sourceHandle = source.locator('.timeline-card-leading[data-drag-handle="true"]');
  await expect(sourceHandle).toHaveCount(1);
  await expect(page.locator('.transport-card [data-drag-handle="true"]')).toHaveCount(0);

  const airportCard = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "桃園機場" }) });
  const parkingCard = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  const lunchCard = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "關西機場" }) });
  await expect(airportCard).toHaveCount(1);
  await expect(parkingCard).toHaveCount(1);
  await expect(lunchCard).toHaveCount(1);
  await expect(page.locator(".transport-warning-stack")).toHaveCount(0);

  await airportCard.getByTitle("鎖定").click();
  await expect(airportCard.locator('.timeline-card-leading[data-drag-handle="true"]')).toHaveCount(0);
  await expect(parkingCard.locator('.timeline-card-leading[data-drag-handle="true"]')).toHaveCount(1);
  await expect(lunchCard.locator('.timeline-card-leading[data-drag-handle="true"]')).toHaveCount(1);
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo adjacent no-op drop does not open reorder confirmation", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const source = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "桃園機場" }) });
  const target = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "關西機場" }) });
  await expect(source).toHaveCount(1);
  await expect(target).toHaveCount(1);

  await source.dragTo(target);

  await expect(page.getByRole("heading", { name: "確認移動行程？" })).toHaveCount(0);
  await expect(page.locator(".timeline-item").filter({ hasText: "06:40" }).getByRole("heading", { name: "桃園機場" })).toBeVisible();
  await expect(page.locator(".timeline-item").filter({ hasText: "11:30" }).getByRole("heading", { name: "關西機場" })).toBeVisible();
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo timed insertion confirms removal and cancellation keeps the original pair", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const initialTransportCount = await page.locator(".transport-card").count();
  const form = await openDemoNewVisitForm(page, "Phase 4.3 新行程", "10:55", "11:20");
  await form.locator('button[type="submit"]').click();

  await expect(page.getByTestId("transport-pair-conflict-dialog")).toHaveCount(0);
  const dialog = page.getByTestId("auto-continuation-dialog");
  await expect(dialog).toContainText("移除 1 張");
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(page.locator(".transport-card")).toHaveCount(initialTransportCount);
  await form.locator('button[type="submit"]').click();
  await dialog.getByRole("button", { name: "確定套用" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator(".timeline-item").filter({ hasText: "Phase 4.3 新行程" })).toHaveCount(1);
  await expect(page.locator(".transport-card")).toHaveCount(initialTransportCount - 1);
  await expect(page.locator(".transport-warning-stack")).toHaveCount(0);
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo edited timed visit uses unified Planner without the removed pair dialog", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const originalCard = page.locator(".timeline-item").filter({ hasText: "02:20" });
  await originalCard.click();
  await originalCard.getByTitle("編輯").click();
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await setTimelineTime(form, "start_time", "10:55");
  await setTimelineTime(form, "end_time", "11:20");
  await form.locator('button[type="submit"]').click();

  await expect(page.getByTestId("transport-pair-conflict-dialog")).toHaveCount(0);
  const scheduleDialog = page.getByTestId("auto-continuation-dialog");
  await expect(scheduleDialog).toContainText("將改為未設定時間");
  await scheduleDialog.getByRole("button", { name: "確定套用" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator(".timeline-item").filter({ hasText: "10:55" }).locator(".time-block")).toContainText("10:55");
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo blank gap and untimed saves do not show the pair prompt", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  let form = await openDemoNewVisitForm(page, "沒有交通卡的空隙", "04:00", "05:00");
  await form.locator('button[type="submit"]').click();
  await expect(page.getByTestId("transport-pair-conflict-dialog")).toHaveCount(0);
  await expect(page.locator(".timeline-item").filter({ hasText: "沒有交通卡的空隙" })).toHaveCount(1);

  form = await openDemoNewVisitForm(page, "未排時間行程", null, null);
  await form.locator('button[type="submit"]').click();
  await expect(page.getByTestId("transport-pair-conflict-dialog")).toHaveCount(0);
  await expect(page.locator(".timeline-item").filter({ hasText: "未排時間行程" })).toHaveCount(1);
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo invalid and overlapping times stay in existing validation without pair prompt", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  let form = await openDemoNewVisitForm(page, "時間錯誤", "11:20", "11:00");
  await form.locator('button[type="submit"]').click();
  await expect(form.locator(".inline-error")).toContainText("結束時間必須晚於開始時間");
  await expect(page.getByTestId("transport-pair-conflict-dialog")).toHaveCount(0);
  await expect(page.getByTestId("auto-continuation-dialog")).toHaveCount(0);

  await page.goto("/demo/timeline");
  form = await openDemoNewVisitForm(page, "重疊行程", "10:45", "11:20");
  await form.locator('button[type="submit"]').click();
  await expect(form.locator(".inline-error")).toContainText("重疊");
  await expect(page.getByTestId("transport-pair-conflict-dialog")).toHaveCount(0);
  await expect(page.getByTestId("auto-continuation-dialog")).toHaveCount(0);
  await expect(form).toBeVisible();
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo time edit has one unified save action and repacks later visits", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const firstVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  await firstVisit.click();
  await firstVisit.getByTitle("編輯").click();
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await expect(form.locator(".form-actions").getByRole("button")).toHaveText(["取消", "儲存"]);
  await expect(form.getByRole("button", { name: "接續", exact: true })).toHaveCount(0);
  await setTimelineTime(form, "start_time", "02:30");
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(page.getByTestId("auto-continuation-dialog")).toHaveCount(0);

  const updatedFirst = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  const shiftedSecond = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "桃園機場" }) });
  await expect(updatedFirst.locator(".time-block")).toContainText("02:30");
  await expect(updatedFirst.locator(".time-block")).toContainText("03:40");
  await expect(shiftedSecond.locator(".time-block")).toContainText("03:40");
  await expect(shiftedSecond.locator(".time-block")).toContainText("07:50");
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo unified continuation preserves durations and removes affected gaps", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const firstVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  await firstVisit.click();
  await firstVisit.getByTitle("編輯").click();
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await setTimelineTime(form, "end_time", "04:00");
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(page.getByTestId("auto-continuation-dialog")).toHaveCount(0);

  const shiftedSecond = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "桃園機場" }) });
  const shiftedThird = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "關西機場" }) });
  await expect(shiftedSecond.locator(".time-block")).toContainText("04:00");
  await expect(shiftedSecond.locator(".time-block")).toContainText("08:10");
  await expect(shiftedThird.locator(".time-block")).toContainText("11:10");
  await expect(shiftedThird.locator(".time-block")).toContainText("12:10");
  await expect(page.getByText("未排時間行程", { exact: true })).toHaveCount(0);
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo unified time edit can be cancelled without saving", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const firstVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  await firstVisit.click();
  await firstVisit.getByTitle("編輯").click();
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await setTimelineTime(form, "start_time", "02:30");
  await expect(page.getByTestId("auto-continuation-dialog")).toHaveCount(0);
  await expect(form).toBeVisible();
  await expect(form.locator('input[name="start_time"]')).toHaveValue("02:30");
  await form.getByRole("button", { name: "取消", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(firstVisit.locator(".time-block")).toContainText("02:20");
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo fixed anchor stays put and overflowing followers become untimed", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  const fixedVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "關西機場" }) });
  await fixedVisit.click();
  await fixedVisit.getByTitle("鎖定").click();

  const firstVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "平安出國停車場" }) });
  await firstVisit.click();
  await firstVisit.getByTitle("編輯").click();
  const form = page.locator(".timeline-day-column.active .item-form:not(.transport-editor-form)");
  await setTimelineTime(form, "end_time", "06:40");
  await form.getByRole("button", { name: "儲存", exact: true }).click();

  const dialog = page.getByTestId("auto-continuation-dialog");
  await expect(dialog).toContainText("部分後續行程無法排入固定行程前或當日 24:00 前，將改為未設定時間");
  await dialog.getByRole("button", { name: "確定套用" }).click();

  const overflowVisit = page.locator(".timeline-item").filter({ has: page.getByRole("heading", { name: "桃園機場" }) });
  await expect(overflowVisit.locator(".time-block")).toContainText("--:--");
  await expect(fixedVisit.locator(".time-block")).toContainText("11:30");
  expect(supabaseRequests).toEqual([]);
  expect(failures).toEqual([]);
});

test("demo partial-time visit is treated as untimed", async ({ page }) => {
  await page.goto("/demo/timeline");
  const partialTimeVisit = page
    .locator('.timeline-item[data-timing="untimed"]')
    .filter({ has: page.getByRole("heading", { name: "京都山科山樂酒店" }) });
  await expect(partialTimeVisit).toBeVisible();
  await expect(partialTimeVisit.locator(".time-block")).toContainText("--:--");
});

test("demo navigation can switch to budget and luggage", async ({ page }) => {
  const failures = collectConsoleFailures(page);
  const supabaseRequests = collectSupabaseRequests(page);

  await page.goto("/demo/timeline");
  await page.getByRole("button", { name: /預算/ }).first().click();
  await expect(page).toHaveURL(/\/demo\/budget$/);
  await expect(page.getByRole("heading", { name: "預算" }).first()).toBeVisible();

  await page.getByRole("button", { name: /行李/ }).first().click();
  await expect(page).toHaveURL(/\/demo\/luggage$/);
  expect(supabaseRequests).toEqual([]);
  await expect(page.getByRole("heading", { name: /個人行李|行李/ }).first()).toBeVisible();
  expect(failures).toEqual([]);
});

test("demo header member entry opens members dialog", async ({ page }) => {
  const failures = collectConsoleFailures(page);

  await page.goto("/demo/timeline");
  const memberPreview = page.locator(".trip-header-member-preview");

  await expect(memberPreview).toHaveAttribute("aria-label", "成員與邀請");
  await expect(memberPreview).toHaveAttribute("title", "成員與邀請");
  await expect(memberPreview.locator(".member-avatar.compact")).toHaveCount(5);
  await expect(memberPreview.locator(".member-avatar.more")).toHaveText("+1");
  await memberPreview.click();

  await expect(page.locator(".members-dialog")).toBeVisible();
  await expect(page.locator(".members-dialog h2")).toHaveText("成員與邀請");
  await expect(page.locator(".members-dialog-section")).toHaveCount(3);
  await page.locator(".members-dialog .ghost-button").click();
  await expect(page.locator(".members-dialog")).toHaveCount(0);

  await page.locator(".trip-header-meta .trip-header-meta-action").last().click();
  await expect(page.locator(".members-dialog")).toBeVisible();
  await page.locator(".modal-backdrop").click({ position: { x: 8, y: 8 } });
  await expect(page.locator(".members-dialog")).toHaveCount(0);
  expect(failures).toEqual([]);
});

test("share route is public and does not show login for invalid token", async ({ page }) => {
  const failures = collectConsoleFailures(page);

  await page.route("**/rest/v1/rpc/get_share_snapshot", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      status: 200,
      body: "null",
    });
  });

  await page.goto("/?share=e2e-invalid-token");

  await expect(page.getByRole("heading", { name: "無法開啟分享頁" })).toBeVisible();
  await expect(page.getByRole("button", { name: "使用 Google 登入" })).toHaveCount(0);
  expect(failures).toEqual([]);
});
