import { expect, test } from "@playwright/test";
import { boot } from "./helpers/expenseBackend.js";
import { backend } from "./helpers/formalBudgetMock.js";
import { collaboratorColors } from "../src/lib/collaboratorColors.js";

test("cancelling transport creation returns the gap in one continuous motion", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/timeline");

  const insert = page.getByRole("button", { name: "新增交通資訊", exact: true }).first();
  const following = page.getByRole("heading", { name: "桃園機場", exact: true });
  const restingTop = (await following.boundingBox()).y;
  await insert.hover();
  await expect.poll(async () => (await following.boundingBox()).y).toBeGreaterThan(restingTop + 12);
  await insert.click();

  const cancel = page.locator(".transport-editor-inline").getByRole("button", { name: "取消", exact: true });
  await cancel.evaluate(button => {
    button.addEventListener("click", () => {
      const entry = button.closest(".timeline-sortable-entry");
      const nextCard = entry.nextElementSibling;
      const flow = entry.querySelector(".timeline-transport-flow");
      const heights = [];
      const alreadyRunning = new Set(flow.getAnimations({ subtree: true }));
      const animations = new Set();
      window.transportCancelMotion = new Promise(resolve => {
        const start = performance.now();
        function sample() {
          heights.push(nextCard.getBoundingClientRect().top);
          flow.getAnimations({ subtree: true }).filter(animation => animation.id === "timeline-height-transition" && !alreadyRunning.has(animation))
            .forEach(animation => animations.add(animation));
          if (performance.now() - start < 380) requestAnimationFrame(sample);
          else resolve({ heights, animations: animations.size });
        }
        sample();
      });
    }, { once: true });
  });
  await cancel.click();

  const motion = await page.evaluate(() => window.transportCancelMotion);
  expect(motion.animations).toBe(1);
  expect(motion.heights.every((height, index, heights) => index === 0 || height <= heights[index - 1] + 1)).toBe(true);
  expect((await following.boundingBox()).y).toBeCloseTo(restingTop, 0);
});

test("demo add itinerary opens the map before showing the new visit form", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo/timeline?dayBoardPreview=1");

  const add = page.getByRole("button", { name: "新增行程", exact: true });
  const search = page.getByRole("textbox", { name: "搜尋地點或貼上 Google Maps 連結" });
  const cancel = page.getByRole("button", { name: "取消新增地點" });
  const form = page.locator(".timeline-add-editor-anchor .item-form");
  await expect(page.getByRole("button", { name: "顯示地圖", exact: true })).toBeVisible();

  await add.click();
  await expect(search).toBeFocused();
  await expect(form).toBeHidden();
  await search.press("Escape");
  await expect(cancel).toBeHidden();
  await expect(form).toBeHidden();

  const mapAdd = page.locator(".map-add-itinerary-button");
  const searchWidth = (await search.boundingBox()).width;
  await expect(mapAdd).toHaveCSS("opacity", "0");
  await expect(mapAdd).toHaveAttribute("aria-hidden", "true");
  await page.getByRole("separator", { name: "調整地圖旁行程欄寬" }).press("Enter");
  await expect(mapAdd).toHaveCSS("opacity", "1");
  await expect(mapAdd).not.toHaveAttribute("aria-hidden", "true");
  expect((await search.boundingBox()).width).toBeCloseTo(searchWidth);
  await expect(page.locator(".map-route-edit-button + .map-add-itinerary-button")).toHaveCount(1);
  await expect(mapAdd).toHaveText("");
  const panel = page.locator(".itinerary-panel");
  await mapAdd.click();
  await expect(search).toBeFocused();
  await expect(panel).toBeHidden();
  await search.fill("京都御苑");
  await page.locator(".places-prediction-list").getByRole("button", { name: "京都御苑", exact: true }).click();
  const confirmAdd = page.getByRole("button", { name: "加入行程", exact: true });
  await expect(confirmAdd).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(form).toBeHidden();
  await confirmAdd.click();
  await expect(panel).toBeVisible();
  await expect(mapAdd).toHaveCSS("opacity", "0");
  await expect(form.locator('input[name="location_name"]')).toHaveValue("京都御苑");
  await expect(form).toHaveClass(/visit-card-editor/);
  const title = form.getByText("新增行程", { exact: true });
  await expect(title).toBeVisible();
  const layout = await form.evaluate((editor) => {
    const heading = editor.querySelector(".form-mode-label").getBoundingClientRect();
    const times = editor.querySelector(".visit-editor-time-row").getBoundingClientRect();
    return { height: heading.height, above: heading.bottom <= times.top, left: heading.left === times.left };
  });
  expect(layout.height).toBeGreaterThan(12);
  expect(layout.above && layout.left).toBe(true);
  await expect(form.locator(".visit-editor-time-row + .visit-editor-primary-row .timeline-visit-icon")).toBeVisible();
  await expect(form.locator(".visit-editor-number")).toHaveCount(0);
  await expect(form.getByRole("button", { name: "儲存" }).locator("svg")).toHaveCount(1);
  await expect(cancel).toBeHidden();
});

test("desktop multi-day columns share a width independently from the map", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/demo/timeline");

  const panel = page.locator(".itinerary-panel");
  const columns = panel.locator(":scope > :is(.timeline-day-column,.timeline-day-preview)");
  const mapHandle = page.getByRole("separator", { name: "調整地圖旁行程欄寬" });
  const dayHandle = panel.locator(".timeline-day-column.active > .day-panel-resize");

  async function dragWidth(handle, delta, verifyWhileDragging) {
    await expect(handle).toBeVisible();
    const { x, y, width, height } = await handle.boundingBox();
    const pointerY = y + height / 2;
    const value = handle.locator(".timeline-panel-resize-tooltip");
    await page.mouse.move(x + width / 2, pointerY);
    await expect(value).toBeVisible();
    expect((await value.boundingBox()).x).toBeGreaterThan(x + width);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + delta, pointerY, { steps: 8 });
    if (verifyWhileDragging) await verifyWhileDragging();
    await page.mouse.up();
    await expect(value).toBeHidden();
  }

  const panelWidth = () => panel.evaluate(element => element.getBoundingClientRect().width);
  const columnWidths = () => columns.evaluateAll(elements => elements.sort((a, b) => Number(a.dataset.dayIndex) - Number(b.dataset.dayIndex))
    .map(element => element.getBoundingClientRect().width));
  await expect.poll(panelWidth).toBe(400);
  const mapBounds = await panel.boundingBox();
  const handleBounds = await mapHandle.boundingBox();
  const edge = mapBounds.x + mapBounds.width;
  const tabs = await page.locator(".day-tabs-shell").boundingBox();
  expect(handleBounds.x).toBeCloseTo(edge);
  expect(handleBounds.y).toBeLessThanOrEqual(tabs.y);
  const scrollbarRight = await panel.evaluate(element => {
    const style = getComputedStyle(element);
    return element.getBoundingClientRect().right - parseFloat(style.borderRightWidth);
  });
  expect(scrollbarRight).toBeLessThanOrEqual(handleBounds.x);
  await page.mouse.move(edge + 2, tabs.y + 5);
  await expect(mapHandle.locator(".timeline-panel-resize-tooltip")).toBeVisible();
  await dragWidth(mapHandle, 40);
  await expect.poll(panelWidth).toBe(440);
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect.poll(columnWidths).toEqual([360, 360, 360, 360, 360, 360]);
  await expect(page.locator(".timeline-panel-resize")).toHaveCount(1);
  await expect(panel.locator(".timeline-day-preview .item-actions")).toHaveCount(0);
  const active = panel.locator(".timeline-day-column.active");
  const selected = await active.boundingBox();
  const dayBounds = await dayHandle.boundingBox();
  expect(Math.abs(dayBounds.x - selected.x - selected.width)).toBeLessThanOrEqual(1);
  await dragWidth(dayHandle, -40, async () => {
    await expect.poll(columnWidths).toEqual(Array(6).fill(320));
  });
  await expect.poll(columnWidths).toEqual(Array(6).fill(320));
  await page.getByRole("button", { name: /DAY 3/ }).click();
  await expect(active).toHaveAttribute("data-day-index", "2");
  await expect(active.locator(".day-panel-resize")).toHaveCount(1);
  await expect.poll(columnWidths).toEqual(Array(6).fill(320));
  await dragWidth(dayHandle, 60, async () => {
    await expect.poll(columnWidths).toEqual(Array(6).fill(380));
  });

  await page.getByRole("button", { name: "顯示地圖", exact: true }).click();
  await expect.poll(panelWidth).toBe(440);
  await mapHandle.press("End");
  await expect.poll(panelWidth).toBe(440);
  await page.setViewportSize({ width: 1150, height: 900 });
  await expect.poll(panelWidth).toBe(410);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(panelWidth).toBe(440);

  await page.reload();
  await expect.poll(panelWidth).toBe(440);
  await dragWidth(mapHandle, -40);
  await expect.poll(panelWidth).toBe(400);
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect.poll(columnWidths).toEqual(Array(6).fill(380));
  await page.getByRole("button", { name: /DAY 3/ }).click();
  await dayHandle.press("ArrowRight");
  await expect.poll(columnWidths).toEqual(Array(6).fill(390));
  await page.getByRole("button", { name: /DAY 1/ }).click();
  await expect.poll(columnWidths).toEqual(Array(6).fill(390));
});

test("map grip responds to proximity without taking over nearby pointer targets", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/demo/timeline");
  const grip = page.locator(".timeline-workbench > .map-panel-resize");
  const value = grip.locator(".timeline-panel-resize-tooltip");
  const { x } = await grip.boundingBox();
  const board = await page.locator(".timeline-workbench").boundingBox();
  const y = board.y + board.height / 2;
  const shape = () => grip.evaluate(el => getComputedStyle(el, "::before").clipPath);
  const resting = await shape();
  expect(resting).toContain("path(");

  await page.mouse.move(x + 32, y);
  await expect.poll(shape).not.toBe(resting);
  await expect(value).toBeHidden();
  expect(await grip.evaluate(el => el.matches(":hover"))).toBe(false);
  await page.mouse.move(x - 2, y);
  expect(await grip.evaluate(el => el.matches(":hover"))).toBe(false);
  await page.mouse.move(x + 5, y);
  await expect(value).toHaveText("點擊收合，拖曳調整寬度");
  await page.mouse.move(x + 100, y);
  await expect.poll(shape).toBe(resting);
  await expect(value).toBeHidden();

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await grip.evaluate(el => getComputedStyle(el, "::before").transitionDuration)).toBe("0s");
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect(grip).toHaveCount(0);
  const dayGrip = page.locator(".day-panel-resize");
  await expect(dayGrip).toHaveCSS("cursor", "col-resize");
  expect(await dayGrip.evaluate(el => getComputedStyle(el, "::before").clipPath)).toBe(resting);
});

test("the map grip collapses on release past minimum and restores or drags open", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/demo/timeline");

  const panel = page.locator(".itinerary-panel");
  const grip = page.locator(".timeline-workbench > .map-panel-resize");
  const width = () => panel.evaluate(el => el.getBoundingClientRect().width);
  async function startDrag() {
    const { x, y, height } = await grip.boundingBox();
    const start = { x: x + 5, y: y + height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    return delta => page.mouse.move(start.x + delta, start.y, { steps: 8 });
  }

  let move = await startDrag();
  await move(-85);
  await expect.poll(width).toBe(315);
  await page.mouse.up();
  await expect.poll(width).toBe(320);
  move = await startDrag();
  await move(80);
  await page.mouse.up();
  await expect.poll(width).toBe(400);

  move = await startDrag();
  await move(-135);
  await expect(grip.getByText("放開收合")).toBeHidden();
  await move(-136);
  await expect(grip.getByText("放開收合")).toBeVisible();
  await expect.poll(width).toBe(264);
  await expect(panel).toHaveCSS("opacity", "1");
  await move(-184);
  await expect.poll(width).toBe(216);
  const expectedOpacity = String(Math.round((216 / 264) * 1e6) / 1e6);
  await expect(panel).toHaveCSS("opacity", expectedOpacity);
  await expect(page.locator(".day-tabs-shell")).toHaveCSS("opacity", expectedOpacity);
  const halfwayGrip = await grip.boundingBox();
  await move(-204);
  expect((await grip.boundingBox()).x).toBeCloseTo(halfwayGrip.x - 20);
  await move(-85);
  await expect(panel).toHaveCSS("opacity", "1");
  await expect(grip.getByText("放開收合")).toBeHidden();
  await move(-136);
  await page.mouse.up();
  await expect(panel).toBeHidden();
  await expect(page.locator(".day-tabs-shell")).toBeHidden();
  await expect(grip).toHaveAccessibleName("展開行程面板");
  const collapsedGlass = await grip.evaluate(element => {
    const glass = getComputedStyle(element.parentElement, "::before");
    const rim = getComputedStyle(element.parentElement, "::after");
    return {
      display: glass.display,
      filter: glass.backdropFilter,
      glassShape: glass.clipPath,
      rimShape: rim.clipPath,
    };
  });
  expect(collapsedGlass.display).toBe("block");
  expect(collapsedGlass.filter).toContain("blur(");
  expect(collapsedGlass.glassShape).toContain("shape(from 0px 0px");
  expect(collapsedGlass.rimShape).toContain("shape(evenodd from 0px 0px");
  await grip.click();
  await expect.poll(width).toBe(400);
  await expect(page.locator(".day-tabs-shell")).toBeVisible();

  await grip.click();
  await expect.poll(async () => {
    const w = await width();
    return w > 0 && w < 400;
  }).toBe(true);
  await expect(panel).toBeHidden();
  await grip.click();
  await expect.poll(async () => {
    const w = await width();
    return w > 0 && w < 400;
  }).toBe(true);
  await expect.poll(width).toBe(400);

  await grip.click();
  await expect(panel).toBeHidden();
  await expect(grip).toHaveAccessibleName("展開行程面板");
  move = await startDrag();
  await move(160);
  await expect.poll(width).toBe(160);
  await expect(panel).toHaveCSS("opacity", "0.606061");
  await expect(page.locator(".day-tabs-shell")).toHaveCSS("opacity", "0.606061");
  await move(385);
  await page.mouse.up();
  await expect.poll(width).toBe(380);

  await grip.press("Enter");
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect(panel).toBeVisible();
  await expect(panel.locator(".timeline-day-preview").first()).toBeVisible();
  await expect(panel.locator(".timeline-day-column.active")).toHaveCSS("width", "360px");
  await expect(page.locator(".timeline-workbench > .side-panels")).toHaveCount(0);
  await page.getByRole("button", { name: "顯示地圖", exact: true }).click();
  await expect(grip).toHaveAccessibleName("展開行程面板");
  await grip.press("Enter");
  await expect.poll(width).toBe(380);
});

test("map-only place preview reveals the Day Board for cancel and save", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 960 });
  await page.goto("/demo/timeline");

  const panel = page.locator(".itinerary-panel");
  const form = panel.locator(".timeline-add-editor-anchor .item-form");
  const search = page.getByRole("textbox", { name: "搜尋地點或貼上 Google Maps 連結" });
  const visit = panel.locator(".timeline-day-column.active .timeline-item").filter({ hasText: "京都御苑" });
  async function openFromMapOnly() {
    await page.getByRole("separator", { name: "調整地圖旁行程欄寬" }).press("Enter");
    await expect(panel).toBeHidden();
    await search.fill("京都御苑");
    await page.locator(".places-prediction-list").getByRole("button", { name: "京都御苑", exact: true }).click();
    const add = page.getByRole("button", { name: "加入行程", exact: true });
    await expect(add).toBeVisible();
    await expect(panel).toBeHidden();
    await add.click();
    await expect(form).toBeVisible();
    await expect(form.locator('input[name="location_name"]')).toHaveValue("京都御苑");
    await expect(form.locator('input[name="location_name"]')).toBeInViewport();
  }

  async function openStayPicker() {
    await form.getByRole("button", { name: "更多設定", exact: true }).click();
    await form.getByRole("button", { name: /關聯住宿/ }).click();
    const choice = form.getByRole("group", { name: "選擇住宿" }).getByRole("button").first();
    await expect(choice).toHaveAttribute("aria-pressed", "false");
    return choice;
  }

  await openFromMapOnly();
  const canceledStay = await openStayPicker();
  await canceledStay.click();
  await expect(canceledStay).toHaveAttribute("aria-pressed", "true");
  await form.getByRole("button", { name: "取消", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(visit).toHaveCount(0);
  await page.getByRole("button", { name: "清除搜尋", exact: true }).click();

  await openFromMapOnly();
  const selectedStay = await openStayPicker();
  const stayName = await selectedStay.locator(".stay-choice-detail > span").textContent();
  await selectedStay.click();
  await expect(selectedStay).toHaveAttribute("aria-pressed", "true");
  await expect(visit).toHaveCount(0);
  await form.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(visit.getByRole("button", { name: `查看住宿：${stayName}` })).toBeVisible();
});

test("focused itinerary card keeps the brand outline when switching to multi-day view", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 960 });
  await page.goto("/demo/timeline");
  const mapMarker = page.getByRole("button", { name: "關西機場", exact: true }).and(page.locator(".static-map-marker"));
  const card = page.locator(".timeline-day-column.active .timeline-item").filter({ hasText: "關西機場" });

  await mapMarker.click();
  await expect(card).toHaveClass(/\bfocused\b/);
  const brandColor = await card.evaluate(element => {
    const sample = document.createElement("span");
    sample.style.color = "var(--color-primary)";
    element.append(sample);
    const color = getComputedStyle(sample).color;
    sample.remove();
    return color;
  });
  await expect(card).toHaveCSS("border-top-color", brandColor);

  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect(page.locator(".timeline-workbench.route-collapsed")).toBeVisible();
  await expect(card).toHaveClass(/\bfocused\b/);
  await expect(card).toHaveCSS("border-top-color", brandColor);

  await page.getByRole("button", { name: "顯示地圖", exact: true }).click();
  await expect(mapMarker).toHaveClass(/\bfocused\b/);
});

test("blank timeline, blank map and Escape clear both itinerary and marker focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo/timeline");
  const marker = page.getByRole("button", { name: "八坂神社", exact: true });
  const card = page.locator(".itinerary-panel .timeline-item").filter({ hasText: "八坂神社" });
  const name = marker.locator(".map-marker-name");
  const columnHeader = page.locator(".itinerary-panel .timeline-column-header");
  const mapArea = page.locator(".kyoto-area");

  for (const clear of [
    () => columnHeader.click({ position: { x: 235, y: 16 } }),
    () => mapArea.click({ position: { x: 650, y: 668 } }),
    () => page.keyboard.press("Escape"),
  ]) {
    await marker.click();
    await expect(marker).toHaveClass(/\bfocused\b/);
    await expect(card).toHaveClass(/\bfocused\b/);
    await expect(name).toBeVisible();
    await clear();
    await expect(marker).not.toHaveClass(/\bfocused\b/);
    await expect(card).not.toHaveClass(/\bfocused\b/);
    await expect(name).toHaveCount(0);
  }

  await page.mouse.move(2, 2);
  await marker.hover();
  await expect(name).toBeVisible();
  await expect(marker).not.toHaveClass(/\bfocused\b/);
});

test("the map-side date tabs travel with the itinerary sidebar in both directions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const startTransition = document.startViewTransition.bind(document);
    document.startViewTransition = callback => {
      // The live pane can still paint before the browser captures the old view.
      const pane = document.querySelector(".timeline-workbench:not(.route-collapsed)");
      window.mapBlurBeforeCapture = pane && getComputedStyle(pane, "::before").backdropFilter;
      window.testMapTransition = startTransition(callback);
      return window.testMapTransition;
    };
  });
  await page.goto("/demo/timeline?dayBoardPreview=1");

  for (const [label, snapshot] of [["顯示地圖", "new"], ["隱藏地圖", "old"]]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    const offsets = await page.evaluate(async snapshot => {
      await window.testMapTransition.ready;
      const animations = document.getAnimations().filter(animation => animation.animationName === "route-sidebar-slide");
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = 190;
      }
      const offsets = ["map-sidebar", "map-sidebar-tabs"].map(layer => {
        const style = getComputedStyle(document.documentElement, `::view-transition-${snapshot}(${layer})`);
        return new DOMMatrix(style.transform).m41;
      });
      for (const animation of animations) animation.play();
      return offsets;
    }, snapshot);

    expect(offsets[0]).toBeLessThan(0);
    expect(offsets[1]).toBeCloseTo(offsets[0]);
    await page.evaluate(() => window.testMapTransition.finished);
    if (snapshot === "old") {
      expect(await page.evaluate(() => window.mapBlurBeforeCapture)).toContain("blur(");
    }
  }
});

test("closing the map with its itinerary pane fully hidden skips the glass slide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const startTransition = document.startViewTransition.bind(document);
    document.startViewTransition = callback => {
      window.testMapTransition = startTransition(callback);
      return window.testMapTransition;
    };
  });
  await page.goto("/demo/timeline");
  const marker = page.getByRole("button", { name: "八坂神社", exact: true });
  await marker.click();
  await expect(marker).toHaveClass(/\bfocused\b/);
  await page.getByRole("separator", { name: "調整地圖旁行程欄寬" }).press("Enter");
  await expect(page.locator(".timeline-top-row")).toHaveAttribute("data-panel-hidden", "true");
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();

  const motion = await page.evaluate(async () => {
    await window.testMapTransition.ready;
    const animations = document.getAnimations();
    const mapSlide = animations.find(animation => animation.animationName === "route-map-slide");
    mapSlide.pause();
    mapSlide.currentTime = 190;
    const style = getComputedStyle(document.documentElement, "::view-transition-old(route-map)");
    const offset = new DOMMatrix(style.transform).m41;
    const duration = mapSlide.effect.getTiming().duration;
    mapSlide.play();
    return { offset, duration, names: animations.map(animation => animation.animationName) };
  });
  expect(motion.offset).toBeGreaterThan(0);
  expect(motion.duration).toBe(380);
  expect(motion.names).not.toContain("route-pane-clip");
  expect(motion.names).not.toContain("route-sidebar-slide");
  await page.evaluate(() => window.testMapTransition.finished);
  await expect(page.locator(".timeline-workbench")).toHaveClass(/\broute-collapsed\b/);
});

test("demo date tabs distinguish board dragging from day selection", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo/timeline?dayBoardPreview=1");

  const board = page.locator("#demo-itinerary-board");
  const toolbar = page.locator(".timeline-top-row");
  const scrollbar = toolbar.getByRole("scrollbar", { name: "左右瀏覽多日行程" });
  const selectedDay = board.locator(".timeline-day-column.active");
  await page.locator('.day-tab[data-day-index="2"]').click();
  await expect(selectedDay).toHaveAttribute("data-day-index", "2");
  await expect(page.locator(".board-scroll-button")).toHaveCount(0);
  await expect(board.getByRole("scrollbar")).toHaveCount(0);

  const tab = await toolbar.locator('.day-tab[data-day-index="3"]').boundingBox();
  const x = tab.x + tab.width / 2;
  const y = tab.y + tab.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 400, y, { steps: 10 });
  await page.mouse.up();

  await expect(scrollbar).toHaveAttribute("aria-valuenow", "100");
  await expect(selectedDay).toHaveAttribute("data-day-index", "2");
  await expect(page.locator(".day-tab.active")).toHaveAttribute("data-day-index", "2");

  await scrollbar.press("Home");
  await expect(scrollbar).toHaveAttribute("aria-valuenow", "0");
  await expect.poll(() => board.evaluate(element => element.scrollLeft)).toBe(0);
  await expect(selectedDay).toHaveAttribute("data-day-index", "2");

  await page.locator('.day-tab[data-day-index="5"]').click();
  await expect(selectedDay).toHaveAttribute("data-day-index", "5");
  await expect(scrollbar).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("button", { name: "顯示地圖", exact: true }).click();
  await expect(scrollbar).toHaveCount(0);
});

test("multi-day tabs stay compact when the board range disappears on resize", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo/timeline?dayBoardPreview=1");

  const nav = page.getByRole("navigation", { name: "日期切換" });
  const tabs = nav.locator(".day-tab");
  const range = nav.getByRole("scrollbar", { name: "左右瀏覽多日行程" });
  const board = page.locator("#demo-itinerary-board");
  const boardOverflow = () => board.evaluate(element => element.scrollWidth - element.clientWidth);
  await expect(tabs).toHaveCount(6);
  await expect.poll(boardOverflow).toBeGreaterThan(1);
  await expect(range).toBeVisible();
  await expect(tabs.first()).toHaveCSS("width", "94px");

  await page.setViewportSize({ width: 2560, height: 900 });
  await expect.poll(boardOverflow).toBeLessThanOrEqual(1);
  await expect(range).toHaveCount(0);
  await expect(tabs.first()).toHaveCSS("width", "94px");
  await expect(tabs.first()).toHaveCSS("height", "32px");
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveClass(/\bactive\b/);
  await expect(board.locator(".timeline-day-column.active")).toHaveAttribute("data-day-index", "1");

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(range).toBeVisible();
  await expect(tabs.nth(1)).toHaveClass(/\bactive\b/);
});

test("the 30-day demo follows the board range and keeps scrolling at both date-strip edges", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo/timeline?dayBoardPreview=1");
  await page.getByRole("button", { name: "系統測試專用", exact: true }).click();

  const nav = page.getByRole("navigation", { name: "日期切換" });
  const tabs = nav.locator(".day-tab");
  const scrollbar = nav.getByRole("scrollbar", { name: "左右瀏覽多日行程" });
  const board = page.locator("#demo-itinerary-board");
  const boardLeft = () => board.evaluate(element => element.scrollLeft);
  const selectedDay = board.locator(".timeline-day-column.active");
  await expect(tabs).toHaveCount(30);
  await tabs.first().click();
  await expect(selectedDay).toHaveAttribute("data-day-index", "0");

  const bounds = await nav.boundingBox();
  const tab = await tabs.nth(1).boundingBox();
  const y = tab.y + tab.height / 2;
  await page.mouse.move(tab.x + tab.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 4, y, { steps: 8 });
  const rightEdgeStart = await boardLeft();
  await expect.poll(boardLeft).toBeGreaterThan(rightEdgeStart + 350);
  await expect.poll(() => nav.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await expect.poll(async () => {
    const range = await scrollbar.boundingBox();
    return range.x >= bounds.x - 1 && range.x + range.width <= bounds.x + bounds.width + 1;
  }).toBe(true);
  await page.mouse.up();

  const rightEdgeStop = await boardLeft();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await boardLeft()).toBe(rightEdgeStop);
  await expect(selectedDay).toHaveAttribute("data-day-index", "0");

  const range = await scrollbar.boundingBox();
  await page.mouse.move(range.x + range.width / 2, range.y + range.height + 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 4, range.y + range.height + 2, { steps: 8 });
  const leftEdgeStart = await boardLeft();
  await expect.poll(boardLeft).toBeLessThan(leftEdgeStart - 200);
  await page.mouse.up();
  await expect(selectedDay).toHaveAttribute("data-day-index", "0");
  await expect(nav.locator(".day-tab.active")).toHaveAttribute("data-day-index", "0");
});

test("the Formal timeline shares the compact date tabs and scrolls without changing the selected day", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const db = backend();
  db.trips[0].end_date = "2090-05-04";
  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "行程路線", exact: true }).click();
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();

  const nav = page.getByRole("navigation", { name: "日期切換" });
  const tabs = nav.locator(".day-tab");
  const scrollbar = nav.getByRole("scrollbar", { name: "左右瀏覽多日行程" });
  const board = page.locator("#formal-itinerary-board");
  const selectedDay = board.locator(".timeline-day-column.active");
  await expect(tabs).toHaveCount(30);
  await expect(nav).toHaveAttribute("title", "點擊日期籤切換，左右拖曳瀏覽");
  await expect(scrollbar).toHaveAttribute("aria-controls", "formal-itinerary-board");
  await expect(tabs.first()).toHaveCSS("width", "94px");
  await expect(tabs.first().locator(".day-tab-date")).toHaveCSS("font-size", "11px");
  await expect(page.locator(".board-scroll-button")).toHaveCount(0);

  await tabs.nth(1).click();
  await expect(selectedDay).toHaveAttribute("data-day-index", "1");
  const day = await tabs.nth(2).boundingBox();
  const x = day.x + day.width / 2;
  const y = day.y + day.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 300, y, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => board.evaluate(element => element.scrollLeft)).toBeGreaterThan(400);
  await expect(selectedDay).toHaveAttribute("data-day-index", "1");
  await expect(nav.locator(".day-tab.active")).toHaveAttribute("data-day-index", "1");
});

test("the Formal map view uses compact date tabs and the multi-day add button", async ({ page }) => {
  await boot(page, backend(), "A", { waitForBudget: false });
  await page.getByRole("button", { name: "行程路線", exact: true }).click();
  const add = page.locator(".timeline-column-header").getByRole("button", { name: "新增行程", exact: true });
  const tabs = page.getByRole("navigation", { name: "日期切換" }).locator(".day-tab");
  const selectedTab = tabs.first();

  await expect(selectedTab).toHaveClass(/\bactive\b/);
  await expect(selectedTab).toHaveCSS("width", "94px");
  await expect(selectedTab).toHaveCSS("height", "32px");
  await expect(selectedTab).not.toContainText("·");
  expect(await tabs.nth(1).evaluate(tab => getComputedStyle(tab, "::before").width)).toBe("1px");
  await expect(selectedTab).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const selectedFill = await selectedTab.evaluate(tab => {
    const fill = getComputedStyle(tab, "::after");
    return { color: fill.backgroundColor, height: fill.height };
  });
  expect(selectedFill).toEqual({ color: "rgb(86, 112, 103)", height: "26px" });
  await expect(selectedTab).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(add).toBeEnabled();
  await expect(add).toHaveCSS("height", "32px");
  await expect(add).toHaveCSS("border-radius", "20px");
  await expect(add).toHaveCSS("background-color", "rgb(50, 82, 72)");
  await expect(add).toHaveCSS("color", "rgb(255, 255, 255)");
  await add.hover();
  await expect(add).toHaveCSS("background-color", "rgb(24, 59, 50)");
  await expect(add).toHaveCSS("color", "rgb(255, 255, 255)");

  await add.click();
  const editor = page.locator(".timeline-add-editor-anchor .item-form");
  const mapSearch = page.getByRole("textbox", { name: "搜尋地點或貼上 Google Maps 連結" });
  await expect(editor.or(mapSearch.and(page.locator(":focus"))).first()).toBeVisible();
});

test("an unselected Formal day tab keeps its collaborator color in the multi-day board", async ({ page }) => {
  const db = backend();
  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "行程路線", exact: true }).click();
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect(page.getByRole("scrollbar", { name: "左右瀏覽多日行程" })).toBeVisible();
  await page.mouse.move(100, 450);
  await page.evaluate(tripId => window.budgetMock.syncTripPresence({
    "peer-session": [{
      sessionId: "peer-session", tripId, userId: "B", userName: "B",
      pageKey: "timeline", dayIndex: 1, colorKey: "purple", updatedAt: new Date().toISOString(),
    }],
  }), db.trips[0].id);

  const peerTab = page.locator('.day-tab[data-day-index="1"]');
  const plainTab = page.locator('.day-tab[data-day-index="2"]');
  await expect(peerTab).toHaveClass(/\bhas-remote-presence\b/);
  await expect(peerTab).not.toHaveClass(/\bactive\b/);
  const [red, green, blue] = collaboratorColors.purple.match(/[a-f\d]{2}/gi).map(hex => parseInt(hex, 16));
  await expect(peerTab).toHaveCSS("border-top-color", `rgb(${red}, ${green}, ${blue})`);
  await expect(peerTab).toHaveCSS("border-top-width", "1px");
  await expect(plainTab).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
});

test("the Day Tab range remeasures and remains draggable after a same-length trip date shift", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo/timeline?dayBoardPreview=1");
  const tabs = page.locator(".day-tab");
  const track = page.locator(".day-tabs-board-track");
  const scrollbar = page.getByRole("scrollbar", { name: "左右瀏覽多日行程" });
  const board = page.locator("#demo-itinerary-board");
  await expect(tabs).toHaveCount(6);
  await expect(tabs.first().locator(".day-tab-date")).toHaveText("4/5");

  await page.getByTitle("編輯旅程日期", { exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "編輯旅程日期", exact: true });
  await dialog.getByRole("textbox", { name: "開始日期", exact: true }).fill("20270406");
  const end = dialog.getByRole("textbox", { name: "結束日期", exact: true });
  await end.fill("20270411");
  await end.press("Tab");
  await dialog.getByRole("button", { name: "儲存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tabs).toHaveCount(6);
  await expect(tabs.first().locator(".day-tab-date")).toHaveText("4/6");
  await expect(tabs.last().locator(".day-tab-date")).toHaveText("4/11");

  await board.evaluate(element => element.scrollLeft = 260);
  await expect.poll(async () => {
    const first = await tabs.first().boundingBox();
    const last = await tabs.last().boundingBox();
    const rangeTrack = await track.boundingBox();
    return rangeTrack && Math.abs(rangeTrack.x - first.x) < 1 &&
      Math.abs(rangeTrack.width - (last.x + last.width - first.x)) < 1;
  }).toBe(true);

  const selected = board.locator(".timeline-day-column.active");
  await expect(selected).toHaveAttribute("data-day-index", "0");
  const tab = await tabs.nth(2).boundingBox();
  const x = tab.x + tab.width / 2;
  const y = tab.y + tab.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 180, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => board.evaluate(element => element.scrollLeft)).toBeGreaterThan(400);
  await expect(selected).toHaveAttribute("data-day-index", "0");
  await expect(scrollbar).toBeVisible();
  await tabs.last().click();
  await expect(selected).toHaveAttribute("data-day-index", "5");
});
