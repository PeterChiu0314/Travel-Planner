import { expect, test } from "@playwright/test";
import { backend, boot } from "./helpers/formalBudgetMock.js";

test("formal overview connects Google Maps and falls back on authorization failure", async ({ page }) => {
  const db = backend();
  db.rows.itinerary_items = [0, 1].map(day => ({
    id: `map-${day}`, trip_id: "trip", day_index: day, item_type: "visit", type: "attraction",
    title: `景點 ${day + 1}`, latitude: 35 + day / 100, longitude: 135.75,
  }));
  await page.route("**/OverviewRouteMap.jsx*", async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/providerId: [^,]+,/, 'providerId: "google",')
      .replace("import.meta.env.VITE_GOOGLE_MAPS_API_KEY", '"local-maps-test-key"');
    await route.fulfill({ response, body });
  });
  await page.addInitScript(() => {
    const state = window.overviewMapTest = { paths: [] };
    class Map {
      constructor(target) { state.target = target; }
      fitBounds() {}
    }
    class LatLngBounds { extend() {} }
    class OverlayView {
      setMap(map) { if (map) this.onAdd(); else this.onRemove(); }
      getPanes() { return { overlayMouseTarget: state.target }; }
    }
    class Polyline {
      constructor(options) { state.paths.push(options.path); }
      setMap() {}
    }
    window.google = { maps: { Map, LatLngBounds, OverlayView, Polyline,
      event: { trigger() {}, addListenerOnce() {} }, importLibrary: async () => ({ Map, LatLngBounds }) } };
  });
  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "旅程總覽" }).click({ timeout: 5000 });
  const map = page.getByLabel("每天一個代表景點的 Google 地圖路線預覽");
  await expect(map.getByRole("button", { name: /D2/ })).toBeVisible();
  expect(await page.evaluate(() => window.overviewMapTest.paths)).toEqual([
    [{ lat: 35, lng: 135.75 }, { lat: 35.01, lng: 135.75 }],
  ]);
  await page.evaluate(() => window.gm_authFailure());
  await expect(page.getByLabel("每日代表點路線圖").getByRole("button", { name: /D2/ })).toBeVisible();
});

for (const [width, height] of [[1920, 1080], [1366, 768]]) {
  test(`planning overview fits ${width} × ${height} and opens the selected day`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-31T12:00:00+08:00"));
    await page.setViewportSize({ width, height });
    await page.goto("/demo/overview");
    const overview = page.getByRole("region", { name: "行前總覽" });
    await expect(overview.getByRole("heading", { name: "行程概覽" })).toBeVisible();
    await expect(overview.locator(".overview-city-plan")).toBeVisible();
    await expect(overview.locator(".overview-map-pin span")).toHaveText(["D1", "D2", "D3", "D4", "D5", "D6"]);
    const markers = await overview.locator(".overview-map-static circle").evaluateAll(nodes =>
      nodes.map(node => node.cx.baseVal.value));
    expect(markers[2]).toBeGreaterThan(markers[0]);
    const pin = overview.getByRole("button", { name: /^D2/ });
    await expect(pin).toBeVisible();
    const hero = page.locator(".overview-hero");
    const title = hero.locator(".trip-header-title-button");
    const destination = hero.getByTitle("編輯目的地", { exact: true });
    const date = hero.getByTitle("編輯旅程日期", { exact: true });
    const summary = hero.locator(".trip-header-meta");
    await expect(destination).toHaveText("日本．京都-琵琶湖");
    await expect(summary.locator("[data-overview-meta]")).toHaveText([
      "2027.04.05 — 04.10", "6 天 5 夜", "旅程規劃中", "距離出發 95 天",
    ]);
    await expect(title).toHaveCSS("font-weight", "600");
    await expect(destination).toHaveCSS("font-weight", "400");
    await expect(date).toHaveCSS("font-weight", "400");
    const countdown = summary.getByText("距離出發 95 天", { exact: true });
    const status = summary.getByText("旅程規劃中", { exact: true });
    await expect(countdown).toHaveCSS("font-weight", "400");
    await expect(countdown).toHaveCSS("font-size", await status.evaluate(el => getComputedStyle(el).fontSize));
    await expect(status).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(hero.getByRole("link", { name: "Cristina Aragon / Unsplash" })).toHaveCSS("font-weight", "400");
    await expect(hero.locator(".trip-header-actions")).toHaveCSS("backdrop-filter", "blur(8px) saturate(1.4)");
    await expect(page.getByText("Demo 資料不會永久保存", { exact: true })).toBeVisible();
    const layout = await overview.evaluate(node => {
      const workspace = node.closest("main");
      const hero = workspace.querySelector(".overview-hero");
      const workspaceBox = workspace.getBoundingClientRect();
      const heroBox = hero.getBoundingClientRect();
      const map = node.querySelector(".overview-map").getBoundingClientRect();
      const side = node.querySelector(".overview-side").getBoundingClientRect();
      const budget = node.querySelector(".overview-budget").getBoundingClientRect();
      const [todo, luggage] = [...node.querySelectorAll(".overview-mini")].map(panel => panel.getBoundingClientRect());
      const stays = node.querySelector(".overview-stays").getBoundingClientRect();
      const identity = hero.querySelector(".trip-header-main").getBoundingClientRect();
      const toolbar = hero.querySelector(".trip-header-actions").getBoundingClientRect();
      const metadata = hero.querySelector(".trip-header-meta").getBoundingClientRect();
      const credit = hero.querySelector(".overview-cover-credit").getBoundingClientRect();
      return {
        heroTop: heroBox.top,
        workspaceInsets: [heroBox.left - workspaceBox.left, workspaceBox.right - heroBox.right],
        moduleGaps: [map.top - heroBox.bottom, stays.top - map.bottom, side.left - map.right,
          todo.top - budget.bottom, luggage.left - todo.right],
        heroRatio: heroBox.height / innerHeight,
        mapRatio: map.width / (map.width + side.width),
        overflow: workspace.scrollHeight - workspace.clientHeight,
        toolbarGap: identity.top - toolbar.bottom,
        creditGap: credit.left - metadata.right,
      };
    });
    expect(layout.heroTop).toBe(16);
    expect(layout.workspaceInsets).toEqual([16, 16]);
    expect(layout.moduleGaps).toEqual([10, 10, 10, 10, 10]);
    expect(layout.heroRatio).toBeCloseTo(0.22, 3);
    expect(layout.mapRatio).toBeCloseTo(0.55, 3);
    expect(layout.overflow).toBe(0);
    expect(layout.toolbarGap).toBeGreaterThanOrEqual(4);
    expect(layout.creditGap).toBeGreaterThanOrEqual(4);
    const budget = overview.locator(".overview-budget");
    await expect(budget.getByRole("heading", { name: "預算概覽" }).locator(".lucide-wallet")).toBeVisible();
    const personalScope = budget.getByRole("button", { name: "個人", exact: true });
    const tripScope = budget.getByRole("button", { name: "全旅程", exact: true });
    await expect(personalScope).toHaveAttribute("aria-pressed", "true");
    await expect(budget.getByText("個人預估支出", { exact: true })).toBeVisible();
    const donut = budget.locator(".overview-donut");
    await expect(donut.getByText("最高支出類別")).toBeVisible();
    await expect(donut.locator("strong")).toHaveText("機票 31%");
    await expect(budget.locator(".overview-budget-data strong")).toHaveText("NT$ 36,883");
    const categories = budget.getByRole("list", { name: "預算分類占比與金額（新台幣）" });
    await expect(categories.getByRole("listitem")).toHaveCount(7);
    const airfare = categories.getByRole("listitem").filter({ hasText: "機票" });
    await expect(airfare.locator(".overview-legend-percent")).toHaveText("31%");
    await expect(airfare.locator(".overview-legend-amount")).toHaveText("11,566");
    await airfare.hover();
    await expect(donut.locator("strong")).toHaveText("NT$ 11,566");
    const ring = await donut.boundingBox();
    await page.mouse.move(ring.x + ring.width / 2, ring.y + ring.height * .94);
    await expect(donut.locator("strong")).toHaveText("NT$ 10,868");
    await tripScope.hover();
    await expect(donut.locator("strong")).toHaveText("機票 31%");
    await expect(budget.getByRole("progressbar")).toHaveCount(0);
    await tripScope.click();
    await expect(tripScope).toHaveAttribute("aria-pressed", "true");
    await expect(budget.getByText("全旅程預估總額")).toBeVisible();
    await expect(budget.locator(".overview-budget-data strong")).toHaveText("NT$ 174,851");
    await expect(donut.locator("strong")).toHaveText("機票 33%");
    await expect(airfare.locator(".overview-legend-percent")).toHaveText("33%");
    await expect(airfare.locator(".overview-legend-percent")).toHaveCSS("font-weight", "500");
    await expect(airfare.locator(".overview-legend-dot")).toHaveCSS("width", "2px");
    await expect(airfare.locator(".overview-legend-amount")).toHaveText("57,830");
    await expect(budget.getByRole("progressbar")).toHaveCount(0);
    await personalScope.click();
    await expect(budget.locator(".overview-budget-data strong")).toHaveText("NT$ 36,883");
    expect(await budget.evaluate(panel => {
      const bounds = panel.getBoundingClientRect();
      const header = panel.querySelector(".overview-panel-heading").getBoundingClientRect();
      const body = panel.querySelector(".overview-budget-body").getBoundingClientRect();
      const personal = panel.querySelector(".overview-budget-data .overview-budget-value").getBoundingClientRect();
      const legend = panel.querySelector(".overview-legend").getBoundingClientRect();
      const percentages = [...panel.querySelectorAll(".overview-legend-row")].map(row => {
        const percent = row.querySelector(".overview-legend-percent").getBoundingClientRect();
        const category = row.querySelector(".overview-legend-category").getBoundingClientRect();
        return { offset: percent.left - row.getBoundingClientRect().left, baseline: percent.bottom === category.bottom };
      });
      return body.top >= header.bottom && body.bottom <= bounds.bottom - 12
        && legend.top - personal.bottom >= (window.innerHeight <= 850 ? 9 : 20)
        && [...panel.querySelectorAll(".overview-legend-row")].every(row => row.scrollWidth === row.clientWidth)
        && percentages.every(item => item.baseline && item.offset === percentages[0].offset);
    })).toBe(true);
    const [titleBox, destinationBox] = await Promise.all([title.boundingBox(), destination.boundingBox()]);
    expect(destinationBox.x - titleBox.x).toBe(3);
    for (const trigger of [title, destination, date]) {
      await trigger.hover();
      await expect(trigger).toHaveCSS("text-decoration-line", "underline");
    }
    await title.click();
    const titleInput = hero.getByRole("textbox", { name: "旅程名稱", exact: true });
    await expect(titleInput).toBeFocused();
    expect(await titleInput.evaluate(input => {
      const style = getComputedStyle(input);
      return input.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) >= parseFloat(style.lineHeight);
    })).toBe(true);
    await titleInput.press("Escape");
    await expect(title).toBeVisible();
    for (const [trigger, name] of [[destination, "編輯旅程目的地"], [date, "編輯旅程日期"]]) {
      await trigger.click();
      const dialog = hero.getByRole("dialog", { name, exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("textbox").first()).toHaveCSS("text-shadow", "none");
      const [heroBox, dialogBox] = await Promise.all([hero.boundingBox(), dialog.boundingBox()]);
      expect(dialogBox.y - heroBox.y - heroBox.height).toBe(10);
      if (trigger === destination) {
        await expect(dialog.getByRole("textbox", { name: "國家", exact: true })).toHaveValue("日本");
        await expect(dialog.getByRole("textbox", { name: "城市", exact: true })).toHaveValue("京都-琵琶湖");
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
    await expect(overview.getByRole("region", { name: "住宿日期帶" })).toContainText("京都車站旅館");
    await pin.click();
    await expect(page).toHaveURL(/\/demo\/timeline$/);
    await expect(page.locator('.day-tab[data-day-index="1"]')).toHaveClass(/\bactive\b/);
  });
}

test("formal overview keeps the trip date editor and normal workspace navigation", async ({ page }) => {
  await boot(page, backend(), "A", { waitForBudget: false });
  await page.getByRole("button", { name: "旅程總覽" }).click();
  const overview = page.getByRole("region", { name: "行前總覽" });
  await expect(overview).toBeVisible();
  await page.getByTitle("編輯旅程日期").click();
  await expect(page.getByRole("dialog", { name: "編輯旅程日期" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "編輯旅程日期" })).toBeHidden();
  await page.getByTitle("編輯目的地", { exact: true }).click();
  await expect(page.getByRole("dialog", { name: "編輯旅程目的地" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "編輯旅程目的地" })).toBeHidden();
  await page.getByRole("button", { name: "更多操作" }).click();
  await expect(page.getByRole("menuitem", { name: "匯出 JSON" })).toBeVisible();
  await page.keyboard.press("Escape");
  await overview.getByRole("button", { name: "查看待辦事項" }).click();
  await expect(page.getByRole("button", { name: "待辦指南", exact: true })).toHaveAttribute("aria-current", "page");
  expect(page.qaErrors).toEqual([]);
});

test("formal overview displays a destination cover and its Unsplash credits", async ({ page }) => {
  const image = "https://images.unsplash.com/test-cover?ixid=fixture";
  await page.route(image, route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="green"/></svg>',
  }));
  await page.route("**/api/overview-cover?q=japan", route => route.fulfill({
    json: { image, author: "Cover Photographer", authorUrl: "https://unsplash.com/@example?utm_source=travel_studio&utm_medium=referral" },
  }));
  await boot(page, backend(), "A", { waitForBudget: false });
  await page.getByRole("button", { name: "旅程總覽" }).click();
  const hero = page.locator(".overview-hero");
  await expect(hero).toHaveAttribute("data-unsplash-cover", "");
  await expect(hero.getByRole("link", { name: "Cover Photographer" })).toHaveAttribute("href", /unsplash\.com\/@example/);
  await expect(hero.getByRole("link", { name: "Unsplash", exact: true })).toBeVisible();
});

test("overview quick checks update progress and undo both completion scenes", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/demo/overview");
  const cards = page.locator(".overview-mini");
  const todo = cards.first();
  const bags = cards.last();
  await expect(todo).toContainText("已完成 1 / 3 項");
  const flowers = todo.locator('.prep-flower[data-open="true"]');
  const initial = await flowers.count();
  await todo.getByRole("checkbox").first().click();
  await expect(todo).toContainText("已完成 2 / 3 項");
  expect(await flowers.count()).toBeGreaterThan(initial);
  await todo.getByRole("checkbox").click();
  await expect(todo).toContainText("待辦全部完成");
  await expect(todo.locator(".prep-petals")).toBeAttached();
  await todo.getByRole("button", { name: /^復原/ }).click();
  await expect(todo).toContainText("已完成 2 / 3 項");
  await expect(todo.locator(".prep-petals")).toHaveCount(0);

  await expect(bags).toContainText("已打包 11 / 44 件");
  await bags.getByRole("checkbox", { name: "打包：常備藥包" }).click();
  await expect(bags).toContainText("已打包 12 / 44 件");
  await expect(bags.getByRole("checkbox")).toHaveCount(4);
  for (let i = 12; i < 44; i++) await bags.getByRole("checkbox").first().click();
  await expect(bags).toContainText("行李已備妥");
  await expect(bags.locator(".prep-fall")).toHaveCount(17);
  await bags.getByRole("button", { name: /^復原/ }).click();
  await expect(bags).toContainText("已打包 43 / 44 件");
  await expect(bags.locator(".prep-fall")).toHaveCount(0);
  await bags.getByRole("button", { name: "查看行李準備" }).click();
  await expect(page).toHaveURL(/\/demo\/luggage$/);
  await page.getByRole("button", { name: "旅程總覽", exact: true }).first().click();
  await expect(bags).toContainText("已打包 43 / 44 件");
  await bags.getByRole("checkbox").click();
  await expect(bags.locator(".prep-fall")).toHaveCount(17);
  await bags.getByRole("button", { name: "查看行李準備" }).click();
  await expect(page).toHaveURL(/\/demo\/luggage$/);
  await page.getByRole("button", { name: "旅程總覽", exact: true }).first().click();
  await expect(bags.locator(".prep-fall").first()).toHaveCSS("animation-name", "none");
});

test("stay strip drags in both directions without opening the stay and merges missing nights", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const db = backend();
  db.trips[0].end_date = "2090-05-05";
  db.rows.accommodations = [
    { id: "first", trip_id: "trip", name: "車站旅館", stay_type: "formal", booking_status: "booked",
      check_in_date: "2090-04-05", check_out_date: "2090-04-15" },
    { id: "second", trip_id: "trip", name: "湖畔旅宿", stay_type: "formal", booking_status: "unbooked",
      check_in_date: "2090-04-17", check_out_date: "2090-04-18" },
  ];
  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "旅程總覽" }).click();
  const strip = page.getByRole("region", { name: "住宿日期帶" });
  const stay = strip.getByTitle("車站旅館");
  await expect(stay).toContainText("04/05 – 04/15");
  await expect(strip.getByTitle("湖畔旅宿")).toContainText("尚未預訂");
  await expect(strip.getByText("尚未安排").first().locator("..")).toContainText("04/15 – 04/17");
  const bounds = await stay.boundingBox();
  async function drag(from, to) {
    await page.mouse.move(bounds.x + from, bounds.y + 20);
    await page.mouse.down();
    await page.mouse.move(bounds.x + to, bounds.y + 20, { steps: 8 });
    await page.mouse.up();
  }
  await drag(650, 150);
  await expect(strip).toBeVisible();
  expect(await strip.evaluate(el => el.scrollLeft)).toBeGreaterThan(450);
  await expect(stay.getByText("車站旅館")).toBeInViewport();
  await drag(150, 650);
  expect(await strip.evaluate(el => el.scrollLeft)).toBeLessThan(5);
  await stay.getByText("車站旅館").click();
  await expect(strip).toBeHidden();
  await expect(page.getByText("車站旅館", { exact: true }).first()).toBeVisible();
});

test("formal overview uses existing todo and versioned assigned luggage commands", async ({ page }) => {
  const db = backend();
  const base = { trip_id: "trip", updated_at: "2026-12-01T00:00:00Z" };
  db.rows.todo_items = [{ ...base, id: "task", title: "訂票", completed: false }];
  db.rows.shared_luggage_items = ["A", "B"].map(id => ({
    ...base, id, title: "公物" + id, assigned_to: id, packed_by_assignee: false,
  }));
  const request = db.request.bind(db);
  let mutation;
  db.request = async call => {
    if (call.name !== "mutate_luggage_item") return request(call);
    mutation = call.args;
    return { data: Object.assign(db.rows.shared_luggage_items[0], mutation.p_payload), error: null };
  };
  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "旅程總覽" }).click();
  const cards = page.locator(".overview-mini");
  await cards.getByRole("checkbox", { name: "完成待辦：訂票" }).click({ timeout: 5000 });
  await expect(cards.first()).toContainText("待辦全部完成");
  expect(db.rows.todo_items[0].completed).toBe(true);
  await expect(cards.last()).toContainText("已打包 0 / 1 件");
  await cards.getByRole("checkbox", { name: "打包：公物A" }).click();
  await expect(cards.last()).toContainText("行李已備妥");
  expect(mutation).toMatchObject({ p_item_id: "A", p_scope: "shared", p_expected_updated_at: base.updated_at,
    p_payload: { packed_by_assignee: true } });
  expect(page.qaErrors).toEqual([]);
});
