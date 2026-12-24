import { expect, test } from "@playwright/test";

test("desktop timeline remembers one width across map and multi-day modes", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/demo/timeline");

  const panel = page.locator(".itinerary-panel");
  const columns = panel.locator(":scope > :is(.timeline-day-column,.timeline-day-preview)");
  const mapHandle = page.getByRole("separator", { name: "調整地圖旁行程欄寬" });
  const dayHandle = page.locator(".timeline-workbench > .map-panel-resize");

  async function dragWidth(handle, delta, fromBottom = false) {
    await expect(handle).toBeVisible();
    const { x, y, width, height } = await handle.boundingBox();
    const pointerY = fromBottom ? y + height - 18 : y + height / 2;
    if (fromBottom) expect(height).toBeGreaterThan(300);
    const value = handle.locator(".timeline-panel-resize-value");
    await page.mouse.move(x + width / 2, pointerY);
    await expect(value).toBeVisible();
    expect((await value.boundingBox()).x).toBeGreaterThan(x + width);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + delta, pointerY, { steps: 8 });
    await page.mouse.up();
    await expect(value).toBeHidden();
  }

  const panelWidth = () => panel.evaluate(element => element.getBoundingClientRect().width);
  const columnWidths = () => columns.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().width));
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
  await expect(mapHandle.locator(".timeline-panel-resize-value")).toBeVisible();
  await dragWidth(mapHandle, 40);
  await expect.poll(panelWidth).toBe(440);
  const firstCard = panel.locator(".timeline-day-column.active .timeline-item").first();
  const mapCardBounds = await firstCard.boundingBox();
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect.poll(columnWidths).toEqual(Array(6).fill(440));
  const dayCardBounds = await firstCard.boundingBox();
  for (const key of ["x", "y", "width", "height"]) {
    expect(dayCardBounds[key]).toBeCloseTo(mapCardBounds[key]);
  }
  const dayBounds = await dayHandle.boundingBox();
  expect(dayBounds.x).toBeCloseTo(mapBounds.x + 440);
  expect(dayBounds.y).toBeCloseTo(mapBounds.y);
  expect(dayBounds.y + dayBounds.height).toBeCloseTo(mapBounds.y + mapBounds.height);

  await dragWidth(dayHandle, -80, true);
  await expect.poll(columnWidths).toEqual(Array(6).fill(360));
  await page.getByRole("button", { name: /DAY 3/ }).click();
  await expect.poll(columnWidths).toEqual(Array(6).fill(360));

  await page.getByRole("button", { name: "顯示地圖", exact: true }).click();
  await expect.poll(panelWidth).toBe(360);
  await mapHandle.press("End");
  await expect.poll(panelWidth).toBe(440);
  await page.setViewportSize({ width: 1150, height: 900 });
  await expect.poll(panelWidth).toBe(410);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(panelWidth).toBe(440);

  await page.reload();
  await expect.poll(panelWidth).toBe(440);
  await mapHandle.dblclick();
  await expect.poll(panelWidth).toBe(400);
  await page.getByRole("button", { name: "隱藏地圖", exact: true }).click();
  await expect.poll(columnWidths).toEqual(Array(6).fill(400));
  await dayHandle.press("ArrowRight");
  await expect.poll(columnWidths).toEqual(Array(6).fill(410));
});
