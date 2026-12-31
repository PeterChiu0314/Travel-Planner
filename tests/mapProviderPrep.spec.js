import { readOwnerSource } from "./helpers/readOwnerSource.js";
import { expect, test } from "@playwright/test";
import { backend, boot } from "./helpers/formalBudgetMock.js";
import fs from "node:fs";
import path from "node:path";
import { getGoogleMapsLoaderErrorMetadata, loadGoogleMapsApi } from "../src/lib/googleMapsLoader.js";
import { buildMapProviderAdapterInput } from "../src/lib/mapProviderAdapter.js";
import { getMapProviderConfig, MAP_PROVIDER_IDS } from "../src/lib/mapProviderConfig.js";
import {
  buildMapProviderDiagnostics,
  shouldLogMapProviderDiagnostics,
} from "../src/lib/mapProviderDiagnostics.js";
import {
  MAX_CUSTOM_ROUTE_POINTS_PER_SEGMENT,
  routeOverrideSegmentKey,
  routeOverridesToSegmentMap,
  validRouteSegmentKeysFromItems,
  validRouteSegmentKeysFromStops,
} from "../src/lib/routeOverrides.js";

const repoRoot = process.cwd();

for (const failure of ["authorization", "setPath"]) {
  test(`Formal map ${failure} failure preserves the trip workspace`, async ({ page }) => {
    const db = backend();
    db.rows.itinerary_items = [0, 1].flatMap(day => [0, 1].map(stop => ({
      id: `stop-${day}-${stop}`, trip_id: "trip", day_index: day, item_type: "visit", type: "attraction",
      title: `Stop ${day}-${stop}`, location_name: `Stop ${day}-${stop}`,
      sort_order: stop, latitude: 35 + day + stop / 100, longitude: 135,
    })));
    db.rows.itinerary_route_overrides = [{
      id: "route", trip_id: "trip", day_index: 1, from_item_id: "stop-1-0", to_item_id: "stop-1-1",
    }];
    db.rows.itinerary_route_override_nodes = [{
      id: "node", route_override_id: "route", node_key: "waypoint", order_key: 0, lat: 36.005, lng: 135.005,
    }];

    await page.route("**/src/components/map/MapPanel.jsx*", async route => {
      const response = await route.fetch();
      const body = (await response.text())
        .replace(/const envProviderId = [^;]+;/, 'const envProviderId = "google";')
        .replace(/const apiKey = [^;]+;/, 'const apiKey = "local-maps-test-key";');
      await route.fulfill({ response, body });
    });
    await page.addInitScript(() => {
      const maps = window.mapsTest = { lines: [], failUpdates: false, failedUpdates: 0 };
      class Map {
        addListener() { return { remove() {} }; }
        setCenter() {}
        setZoom() {}
        fitBounds() {}
      }
      class Marker {
        addListener() {}
        setMap() {}
        setIcon() {}
        setZIndex() {}
      }
      class Polyline {
        constructor({ map, path }) {
          this.map = map;
          this.path = path;
          maps.lines.push(this);
        }
        setMap(map) { this.map = map; }
        setPath(path) {
          if (maps.failUpdates) {
            maps.failedUpdates++;
            throw new TypeError("Cannot read properties of undefined (reading 'setAt')");
          }
          this.path = path;
        }
      }
      class LatLngBounds { extend() {} }
      window.google = { maps: { Map, Marker, Polyline, LatLngBounds, importLibrary: async () => ({ Map, LatLngBounds }) } };
    });

    await boot(page, db, "A", { waitForBudget: false });
    const nav = name => page.getByRole("button", { name, exact: true });
    const day = index => page.locator(`.day-tab[data-day-index="${index}"]`);
    const livePath = () => page.evaluate(() => (window.mapsTest.lines.find(line => line.map)?.path || [])
      .map(({ lat, lng }) => ({ lat, lng })));
    await nav("行程路線").click();
    await expect.poll(livePath).toHaveLength(2);
    await day(1).click();
    await expect.poll(livePath).toEqual([
      { lat: 36, lng: 135 }, { lat: 36.005, lng: 135.005 }, { lat: 36.01, lng: 135 },
    ]);

    if (failure === "authorization") {
      await page.evaluate(() => window.gm_authFailure());
    } else {
      await page.evaluate(() => { window.mapsTest.failUpdates = true; });
      db.rows.itinerary_route_override_nodes[0].lat = 36.006;
      await db.emit("itinerary_route_overrides");
      await expect.poll(() => page.evaluate(() => window.mapsTest.failedUpdates)).toBe(1);
    }

    await expect(page.getByLabel("Static map markers")).toBeVisible();
    await expect.poll(livePath).toEqual([]);
    await day(0).click();
    await expect(page.getByLabel("Static map markers")).toBeVisible();
    await nav("旅程總覽").click();
    await expect(page.getByRole("region", { name: "今日模式" })).toBeVisible();
    await nav("住宿資訊").click();
    await expect(nav("行程路線")).toBeVisible();
    expect(page.qaErrors).toEqual([]);
  });
}

function readRepoFile(filePath) {
  return fs.readFileSync(path.join(repoRoot, filePath), "utf8").replace(/\r\n/g, "\n");
}

async function bootFormalWithCameraMock(page, db) {
  await page.route("**/src/components/map/MapPanel.jsx*", async route => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace(/const envProviderId = [^;]+;/, 'const envProviderId = "google";')
      .replace(/const apiKey = [^;]+;/, 'const apiKey = "local-maps-test-key";');
    await route.fulfill({ response, body });
  });
  await page.addInitScript(() => {
    const camera = window.cameraTest = { fits: [], moves: [], pans: [], zoom: 12 };
    class Map {
      constructor(canvas) { this.canvas = camera.canvas = canvas; }
      addListener(type, callback) {
        const clickSurface = event => { if (event.target === this.canvas) callback(event); };
        if (type === "click") this.canvas.addEventListener(type, clickSurface);
        return { remove: () => this.canvas.removeEventListener(type, clickSurface) };
      }
      fitBounds(bounds, padding) {
        camera.fits.push({ points: bounds.points, padding });
        camera.zoom = 12;
      }
      setCenter(center) { camera.center = center; }
      setZoom(zoom) { camera.zoom = zoom; }
      panTo(position) { camera.moves.push(position); }
      panBy(x, y) { camera.pans.push({ x, y }); }
    }
    class Marker {
      constructor({ title, position }) {
        this.position = position;
        this.button = document.createElement("button");
        this.button.textContent = title;
        camera.canvas.append(this.button);
      }
      addListener(type, callback) { this.button.addEventListener(type, callback); }
      getPosition() { return this.position; }
      setMap(map) { if (!map) this.button.remove(); }
      setIcon() {}
      setZIndex() {}
    }
    class LatLngBounds {
      points = [];
      extend(point) { this.points.push(point); }
    }
    class OverlayView {
      setMap(map) { if (map) this.draw(); }
      getProjection() { return { fromLatLngToContainerPixel: () => ({ x: 650, y: 350 }) }; }
    }
    window.google = { maps: { Map, Marker, LatLngBounds, OverlayView, Point: class {}, Size: class {},
      importLibrary: async () => ({ Map, LatLngBounds }) } };
  });

  await boot(page, db, "A", { waitForBudget: false });
  await page.getByRole("button", { name: "行程路線", exact: true }).click();
}

test("Formal itinerary markers and cards center the map at its current zoom", async ({ page }) => {
  const db = backend();
  db.rows.itinerary_items = [0, 1].map(index => ({
    id: `visit-${index}`, trip_id: "trip", day_index: 0, item_type: "visit", type: "attraction",
    title: `景點 ${index + 1}`, location_name: `景點 ${index + 1}`,
    sort_order: index, latitude: 35 + index, longitude: 135, start_time: "16:30", end_time: "20:40",
  }));
  db.rows.trip_saved_places = [{
    trip_id: "trip", revision: 1, categories: ["attraction"],
    places: [{ key: "saved-a", displayName: "收藏景點", latitude: 34, longitude: 134, type: "attraction" }],
  }];
  await bootFormalWithCameraMock(page, db);
  const marker = page.getByLabel("Google map destination markers").getByRole("button", { name: "景點 2", exact: true });
  const markerName = page.locator(".map-marker-name").filter({ hasText: "景點 2" });
  const savedMarker = page.getByLabel("Google map destination markers").getByRole("button", { name: "收藏景點", exact: true });
  const savedName = page.locator(".map-marker-name").filter({ hasText: "收藏景點" });
  await savedMarker.hover();
  await expect(savedName).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(savedName).toHaveCount(0);
  await marker.hover();
  await expect(markerName).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(markerName).toHaveCount(0);
  await marker.click();
  await expect(page.locator(".itinerary-panel .timeline-item.focused")).toContainText("景點 2");
  await page.mouse.move(1, 1);
  await expect(markerName).toBeVisible();
  const details = page.getByRole("dialog", { name: "行程詳情" });
  await expect(details).toHaveCount(0);
  await marker.click();
  expect(await page.evaluate(() => ({ zoom: window.cameraTest.zoom, moves: window.cameraTest.moves }))).toEqual({
    zoom: 12, moves: [{ lat: 36, lng: 135 }, { lat: 36, lng: 135 }],
  });
  await page.locator(".google-map-canvas").click({ position: { x: 780, y: 580 } });
  await expect(page.locator(".itinerary-panel .timeline-item.focused")).toHaveCount(0);
  await expect(markerName).toHaveCount(0);
  await page.evaluate(() => { window.cameraTest.zoom = 17; });
  await page.locator(".itinerary-panel .timeline-item").filter({ hasText: "景點 1" }).click();
  await expect.poll(() => page.evaluate(() => ({ zoom: window.cameraTest.zoom, position: window.cameraTest.moves.at(-1) })))
    .toEqual({ zoom: 17, position: { lat: 35, lng: 135 } });
  await page.getByRole("separator", { name: "調整地圖旁行程欄寬" }).press("Enter");
  await expect(page.locator('.timeline-top-row')).toHaveAttribute("data-panel-hidden", "true");
  await expect(details.getByRole("heading", { name: "景點 1" })).toBeVisible();
  await expect(page.locator(".map-marker-name")).toHaveCount(0);
  await marker.click();
  await expect.poll(() => page.evaluate(() => window.cameraTest.moves.at(-1))).toEqual({ lat: 36, lng: 135 });
  await expect(details).toContainText("16:30–20:40");
  await expect(details.getByRole("heading", { name: "景點 2" })).toBeVisible();
  await expect(markerName).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  await expect(markerName).toHaveCount(0);
});

test("Formal day changes fit the itinerary markers in the map area beside the current pane width", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const db = backend();
  db.rows.itinerary_items = [2, 2, 2, 1].flatMap((count, day) => Array.from({ length: count }, (_, index) => ({
    id: `visit-${day}-${index}`, trip_id: "trip", day_index: day, item_type: "visit", type: "attraction",
    title: `景點 ${day + 1}-${index + 1}`, location_name: `景點 ${day + 1}-${index + 1}`,
    sort_order: index, latitude: 30 + day + index / 10, longitude: 135 + index / 10,
  })));
  await bootFormalWithCameraMock(page, db);

  const pane = page.locator(".itinerary-panel");
  const grip = page.getByRole("separator", { name: "調整地圖旁行程欄寬" });
  const openPane = page.getByRole("separator", { name: "展開行程面板" });
  const dayTab = index => page.locator(`.day-tab[data-day-index="${index}"]`);
  const lastFit = () => page.evaluate(() => window.cameraTest?.fits.at(-1));
  const expectedPoints = day => [0, 1].map(index => ({ lat: 30 + day + index / 10, lng: 135 + index / 10 }));
  const leftInset = async () => {
    const board = await pane.boundingBox();
    const map = await page.locator(".google-map-canvas").boundingBox();
    return Math.ceil(board.x + board.width - map.x);
  };

  await dayTab(1).click();
  await expect.poll(lastFit).toMatchObject({ points: expectedPoints(1) });
  const initialFit = await lastFit();
  const initialInset = await leftInset();
  expect(initialFit.padding.left - initialFit.padding.right).toBe(initialInset);

  await grip.press("End");
  const widerInset = await leftInset();
  expect(widerInset).toBeGreaterThan(initialInset);
  await dayTab(2).click();
  await expect.poll(lastFit).toMatchObject({ points: expectedPoints(2) });
  const widerFit = await lastFit();
  expect(widerFit.padding.left - widerFit.padding.right).toBe(widerInset);

  await grip.press("Enter");
  await expect(openPane).toBeVisible();
  db.rows.itinerary_items.find(item => item.id === "visit-2-0").latitude = 32.05;
  await db.emit("itinerary_items");
  await expect.poll(lastFit).toMatchObject({
    points: [{ lat: 32.05, lng: 135 }, expectedPoints(2)[1]],
    padding: { left: widerFit.padding.right, right: widerFit.padding.right },
  });

  await openPane.press("Enter");
  await dayTab(3).click();
  await expect.poll(() => page.evaluate(() => ({
    center: window.cameraTest.center, offset: window.cameraTest.pans.at(-1), zoom: window.cameraTest.zoom,
  }))).toEqual({ center: { lat: 33, lng: 135 }, offset: { x: -widerInset / 2, y: 0 }, zoom: 14 });
});

test("Demo itinerary marker shows a glass card only when the itinerary panel is fully collapsed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo/timeline");
  const marker = page.getByRole("button", { name: "八坂神社", exact: true });
  const name = marker.locator(".map-marker-name");
  const details = page.getByRole("dialog", { name: "行程詳情" });
  const collapsePane = page.getByRole("separator", { name: "調整地圖旁行程欄寬" });
  const expandPane = page.getByRole("separator", { name: "展開行程面板" });
  await expect(name).toBeHidden();
  await collapsePane.press("Enter");
  await marker.hover();
  await expect(name).toBeVisible();
  await expect(details).toHaveCount(0);
  await expandPane.press("Enter");
  await marker.hover();
  await expect(name).toBeVisible();
  await expect(name).toHaveCSS("backdrop-filter", "blur(8px) saturate(1.1)");
  const nameBox = await name.boundingBox();
  const markerBox = await marker.boundingBox();
  expect(nameBox.y + nameBox.height).toBeLessThan(markerBox.y);

  await marker.click();
  await page.mouse.move(1, 1);
  await expect(name).toBeVisible();
  await expect(page.locator(".itinerary-panel .timeline-item.focused")).toContainText("八坂神社");
  await expect(details).toHaveCount(0);

  await collapsePane.press("Enter");
  await expect(page.locator(".timeline-top-row")).toHaveAttribute("data-panel-hidden", "true");
  await expect(details.getByRole("heading", { name: "八坂神社" })).toBeVisible();
  const badge = details.getByText("景點", { exact: true });
  await expect(badge).toHaveCSS("background-color", "rgb(235, 229, 222)");
  await expect(badge).toHaveCSS("color", "rgb(101, 78, 55)");
  const category = await badge.boundingBox();
  const times = await details.getByText("16:30–20:40", { exact: true }).boundingBox();
  expect(times.x - (category.x + category.width)).toBeCloseTo(14, 0);
  expect(Math.abs(times.y - category.y)).toBeLessThan(5);
  await expect(details).toContainText("晚餐/夜櫻/夜遊");
  await expect(details.getByRole("link", { name: "Google Maps" })).toBeVisible();
  await expect(details).toHaveCSS("backdrop-filter", "blur(8px) saturate(1.1)");
  await expect(name).toHaveCount(0);
  await page.getByRole("button", { name: "關西機場", exact: true }).hover();
  await expect(page.locator(".map-marker-name")).toHaveCount(0);
  await expect(details.getByRole("heading", { name: "八坂神社" })).toBeVisible();
  await expandPane.press("Enter");
  await expect(details).toHaveCount(0);
  await expect(name).toBeVisible();
  await collapsePane.press("Enter");
  await expect(details).toBeVisible();

  const closeDetails = details.getByRole("button", { name: "關閉行程詳情" });
  await closeDetails.hover();
  await expect(closeDetails).toHaveCSS("background-color", "rgba(255, 255, 255, 0.48)");
  await expect(closeDetails).toHaveCSS("border-radius", "50%");
  await closeDetails.click();
  await expect(details).toHaveCount(0);
  const savedMarker = page.getByRole("button", { name: "收藏點位 錦市場" });
  const savedName = savedMarker.locator(".map-marker-name");
  await page.mouse.move(1, 1);
  await savedMarker.focus();
  await expect(savedName).toBeHidden();
  await savedMarker.hover();
  await expect(savedName).toHaveCSS("backdrop-filter", "blur(8px) saturate(1.1)");
  await expect(savedName).toHaveCSS("border-top-width", "0px");
  const savedNameBox = await savedName.boundingBox();
  const savedMarkerBox = await savedMarker.boundingBox();
  expect(savedNameBox.y + savedNameBox.height).toBeLessThan(savedMarkerBox.y);
  await page.mouse.move(1, 1);
  await expect(savedName).toBeHidden();
  await savedMarker.click();
  const savedPreview = page.getByRole("dialog", { name: "確認地點" });
  await expect(savedPreview).toHaveCSS("backdrop-filter", "blur(8px) saturate(1.1)");
  await expect(savedName).toHaveCount(0);
  await savedPreview.getByRole("button", { name: "關閉地點預覽" }).click();
  await marker.click();
  await expect(details).toBeVisible();
  await expandPane.press("Enter");
  await expect(details).toHaveCount(0);
  await expect(name).toBeVisible();
});

test("the focused marker label and card fade in sequence when the itinerary pane changes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/demo/timeline");
  const marker = page.getByRole("button", { name: "八坂神社", exact: true });
  const name = marker.locator(".map-marker-name");
  const details = page.getByRole("dialog", { name: "行程詳情" });
  await marker.click();
  await expect(name).toBeVisible();

  await page.evaluate(() => {
    const surface = document.querySelector(".kyoto-map");
    const steps = window.markerSwapSteps = [];
    const observer = new MutationObserver(() => {
      const label = surface.querySelector(".static-map-marker.focused .map-marker-name");
      const card = surface.querySelector(".itinerary-marker-details");
      if (label && card) steps.push("both");
      const phase = label?.dataset.markerSwap || card?.dataset.markerSwap;
      const step = phase && `${label ? "label" : "card"}:${phase}`;
      if (step && steps.at(-1) !== step) steps.push(step);
    });
    observer.observe(surface, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-marker-swap"] });
  });

  await page.getByRole("separator", { name: "調整地圖旁行程欄寬" }).press("Enter");
  await expect(details).toHaveAttribute("data-marker-swap", "in");
  await expect(details).toHaveCSS("opacity", "1");
  await page.getByRole("separator", { name: "展開行程面板" }).press("Enter");
  await expect(name).toHaveAttribute("data-marker-swap", "in");
  await expect(name).toHaveCSS("opacity", "1");
  expect(await page.evaluate(() => window.markerSwapSteps)).toEqual(["label:out", "card:in", "card:out", "label:in"]);
  await expect(marker).toHaveClass(/\bfocused\b/);
});

test("Phase 4.9c keeps the default map provider static and Google lazy-only", () => {
  expect(getMapProviderConfig()).toEqual({
    mode: "formal",
    providerId: MAP_PROVIDER_IDS.STATIC,
    requestedProviderId: MAP_PROVIDER_IDS.STATIC,
    loadMode: "eager",
    canLoadRealMap: false,
    apiKeyAvailable: false,
    apiKey: "",
    placesEnabled: false,
    placesLibraries: [],
    fallbackReason: null,
    fallbackProviderId: MAP_PROVIDER_IDS.STATIC,
  });

  expect(getMapProviderConfig({ providerId: MAP_PROVIDER_IDS.GOOGLE })).toMatchObject({
    mode: "formal",
    providerId: MAP_PROVIDER_IDS.GOOGLE,
    loadMode: "lazy",
    canLoadRealMap: false,
    fallbackProviderId: MAP_PROVIDER_IDS.STATIC,
  });
});

test("Phase 5.1a forces Demo map provider config to static", () => {
  expect(
    getMapProviderConfig({
      mode: "demo",
      providerId: MAP_PROVIDER_IDS.GOOGLE,
      enableRealMap: true,
    }),
  ).toEqual({
    mode: "demo",
    providerId: MAP_PROVIDER_IDS.STATIC,
    requestedProviderId: MAP_PROVIDER_IDS.GOOGLE,
    loadMode: "eager",
    canLoadRealMap: false,
    apiKeyAvailable: false,
    placesEnabled: false,
    placesLibraries: [],
    fallbackReason: "demo-static",
    fallbackProviderId: MAP_PROVIDER_IDS.STATIC,
  });
});

test("Phase 5.1b keeps Formal Google provider behind API key availability", () => {
  expect(
    getMapProviderConfig({
      mode: "formal",
      providerId: MAP_PROVIDER_IDS.GOOGLE,
      enableRealMap: true,
    }),
  ).toMatchObject({
    mode: "formal",
    providerId: MAP_PROVIDER_IDS.GOOGLE,
    canLoadRealMap: false,
    apiKeyAvailable: false,
    fallbackReason: "missing-api-key",
  });

  expect(
    getMapProviderConfig({
      mode: "formal",
      providerId: MAP_PROVIDER_IDS.GOOGLE,
      enableRealMap: true,
      apiKey: "fake-test-key",
    }),
  ).toMatchObject({
    mode: "formal",
    providerId: MAP_PROVIDER_IDS.GOOGLE,
    loadMode: "lazy",
    canLoadRealMap: true,
    apiKeyAvailable: true,
    fallbackReason: null,
  });

  expect(getMapProviderConfig({ mode: "formal", providerId: "unknown" })).toMatchObject({
    providerId: MAP_PROVIDER_IDS.STATIC,
    canLoadRealMap: false,
  });
});

test("Phase 5.1d normalizes provider and mode env-style values", () => {
  ["google", "google ", " GOOGLE "].forEach((providerId) => {
    expect(
      getMapProviderConfig({
        mode: " FORMAL ",
        providerId,
        enableRealMap: true,
        apiKey: " fake-test-key ",
      }),
    ).toMatchObject({
      mode: "formal",
      providerId: MAP_PROVIDER_IDS.GOOGLE,
      requestedProviderId: MAP_PROVIDER_IDS.GOOGLE,
      canLoadRealMap: true,
      apiKeyAvailable: true,
      fallbackReason: null,
    });
  });

  expect(
    getMapProviderConfig({
      mode: " DEMO ",
      providerId: " GOOGLE ",
      enableRealMap: true,
      apiKey: "fake-test-key",
    }),
  ).toMatchObject({
    mode: "demo",
    providerId: MAP_PROVIDER_IDS.STATIC,
    requestedProviderId: MAP_PROVIDER_IDS.GOOGLE,
    canLoadRealMap: false,
    fallbackReason: "demo-static",
  });
});

test("Phase 5.1d logs gated map provider diagnostics without exposing API keys", () => {
  expect(shouldLogMapProviderDiagnostics("?debugMap=1")).toBe(true);
  expect(shouldLogMapProviderDiagnostics("?debugMap=0")).toBe(false);
  expect(shouldLogMapProviderDiagnostics("?other=1")).toBe(false);

  const providerConfig = getMapProviderConfig({
    mode: "formal",
    providerId: " GOOGLE ",
    enableRealMap: true,
    apiKey: "secret-test-key",
  });
  const diagnostics = buildMapProviderDiagnostics(providerConfig);

  expect(diagnostics).toEqual({
    mode: "formal",
    requestedProvider: MAP_PROVIDER_IDS.GOOGLE,
    resolvedProvider: MAP_PROVIDER_IDS.GOOGLE,
    hasGoogleMapsKey: true,
    shouldUseGoogleProvider: true,
    fallbackReason: null,
  });
  expect(JSON.stringify(diagnostics)).not.toContain("secret-test-key");

  expect(buildMapProviderDiagnostics(providerConfig, { loaderFailed: true })).toMatchObject({
    resolvedProvider: MAP_PROVIDER_IDS.STATIC,
    shouldUseGoogleProvider: false,
    fallbackReason: "loader-failure",
  });
});

test("Phase 5.1d Formal Google provider path does not depend on route markers", () => {
  const providerConfig = getMapProviderConfig({
    mode: "formal",
    providerId: MAP_PROVIDER_IDS.GOOGLE,
    enableRealMap: true,
    apiKey: "fake-test-key",
  });
  const adapterInput = buildMapProviderAdapterInput({ markers: [] });

  expect(adapterInput.markers).toEqual([]);
  expect(providerConfig).toMatchObject({
    mode: "formal",
    providerId: MAP_PROVIDER_IDS.GOOGLE,
    canLoadRealMap: true,
    fallbackReason: null,
  });
  expect(buildMapProviderDiagnostics(providerConfig)).toMatchObject({
    resolvedProvider: MAP_PROVIDER_IDS.GOOGLE,
    shouldUseGoogleProvider: true,
  });
});

test("Phase 5.1b Google Maps loader fails safely without an API key", async () => {
  await expect(loadGoogleMapsApi()).rejects.toThrow("Missing Google Maps API key");
});

test("Phase 5.1d Google Maps loader uses basic Maps library and safe diagnostics", () => {
  const loaderSource = readRepoFile("src/lib/googleMapsLoader.js");
  const secretKey = "secret-test-key";
  const metadata = getGoogleMapsLoaderErrorMetadata({
    name: "TypeError",
    message: `Failed to fetch https://maps.googleapis.com/maps/api/js?key=${secretKey}&v=weekly`,
    code: "ERR_TEST",
    stack: `TypeError: Failed to fetch https://maps.googleapis.com/maps/api/js?key=${secretKey}&v=weekly\n    at sw.js:42`,
  });

  expect(loaderSource).toContain("setOptions");
  expect(loaderSource).toContain('importLibrary("maps")');
  expect(loaderSource).toContain("libraries = []");
  expect(loaderSource).toContain("normalizeLibraries");
  expect(loaderSource).not.toContain("new Loader");
  expect(loaderSource).not.toContain('importLibrary("places")');
  expect(loaderSource).not.toContain('importLibrary("routes")');
  expect(loaderSource).not.toContain('importLibrary("geocoding")');
  expect(loaderSource).toContain("[GoogleMapsLoader] diagnostics");
  expect(loaderSource).toContain("shouldLogMapProviderDiagnostics(search)");
  expect(metadata).toMatchObject({
    name: "TypeError",
    code: "ERR_TEST",
  });
  expect(JSON.stringify(metadata)).not.toContain(secretKey);
  expect(metadata.message).toContain("key=[redacted]");
  expect(metadata.stackFirstLine).toContain("key=[redacted]");
});

test("Phase 5.1d service worker leaves Google Maps external loading network-only", () => {
  const serviceWorkerSource = readRepoFile("design/sw.js");

  expect(serviceWorkerSource).toContain('"maps.googleapis.com"');
  expect(serviceWorkerSource).toContain('"maps.gstatic.com"');
  expect(serviceWorkerSource).toContain("if (isGoogleMapsRequest(url)) return");
  expect(serviceWorkerSource).toContain("if (url.origin !== self.location.origin) return");
  expect(serviceWorkerSource).toContain("caches.match(request)");
});

test("Phase 4.9c adapter passes provider-neutral marker and focus input", () => {
  const marker = { id: "map-marker:visit-a", itemId: "visit-a", latitude: 35, longitude: 135 };
  const onFocusItem = () => {};
  const adapterInput = buildMapProviderAdapterInput({
    markers: [marker],
    focusedMapState: {
      focusedItemId: "visit-a",
      focusedItemType: "destination",
      focusedMarkerId: "map-marker:visit-a",
      transportEndpointMarkerIds: { fromMarkerId: null, toMarkerId: null, markerIds: [] },
    },
    onFocusItem,
  });

  expect(adapterInput).toMatchObject({
    markers: [marker],
    focusedItemId: "visit-a",
    focusedItemType: "destination",
    focusedMarkerId: "map-marker:visit-a",
    transportEndpointMarkerIds: { markerIds: [] },
  });
  expect(adapterInput.onMarkerFocus).toBe(onFocusItem);
  expect(JSON.stringify(adapterInput).toLowerCase()).not.toContain("google");
});

test("Phase 5.1c keeps Google code isolated to the lazy provider and rejects unapproved map packages", () => {
  const appSource = readOwnerSource("src/components/timeline/ItineraryTimeline.jsx");
  const packageJson = readRepoFile("package.json");
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");

  expect(mapPanelSource).toContain('import("./providers/GoogleMapProvider.lazy.jsx")');
  expect(appSource).not.toContain("VITE_GOOGLE_MAPS_API_KEY");
  expect(appSource).not.toContain("@googlemaps");
  expect(appSource).not.toContain("google.maps");
  expect(mapPanelSource).not.toContain("@googlemaps");
  expect(mapPanelSource).not.toContain("google.maps");
  expect(googleProviderSource).toContain("loadGoogleMapsApi");
  expect(googleProviderSource).toContain("window.google?.maps");
  expect(packageJson).toContain("@googlemaps/js-api-loader");
  expect(packageJson).not.toContain("@react-google-maps");
  expect(packageJson).not.toContain("leaflet");
  expect(packageJson).not.toContain("maplibre");
});

test("Phase 5.1c Google provider stays markers-only and provider-neutral", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");

  expect(googleProviderSource).toContain("marker.hasCoordinates");
  expect(googleProviderSource).toContain("new MapConstructor");
  expect(googleProviderSource).toContain("new MarkerConstructor");
  expect(googleProviderSource).toContain("onFocusItem?.(marker.itemId)");
  expect(googleProviderSource).toContain("marker.setMap(null)");
  expect(googleProviderSource).toContain("fitBounds");
  expect(googleProviderSource).toContain("panTo");
  expect(googleProviderSource).not.toContain("Directions");
  expect(googleProviderSource).not.toContain("Routes");
  expect(googleProviderSource).not.toContain("fetchFields");
  expect(googleProviderSource).not.toContain("normalizePlaceDetailsResult");
  expect(googleProviderSource).not.toContain("Geocoding");
  expect(googleProviderSource).not.toContain("AdvancedMarkerElement");
});

test("Phase 5.1d Google provider keeps base map without the empty-day hint", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");

  expect(googleProviderSource).toContain("DEFAULT_ZOOM");
  expect(googleProviderSource).not.toContain("This day has no coordinate markers yet");
  expect(googleProviderSource).toContain("mapRef.current.setCenter(DEFAULT_CENTER)");
  expect(googleProviderSource).not.toContain("renderFailed || !coordinateMarkers.length");
});

test("Phase 5.1d Google provider attempts loader from its own ready container", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");

  expect(googleProviderSource).toContain('const [status, setStatus] = useState("idle")');
  expect(googleProviderSource).toContain("const [containerReady, setContainerReady] = useState(false)");
  expect(googleProviderSource).toContain("if (!containerReady || mapUnavailableRef.current) return undefined");
  expect(googleProviderSource).toContain("loadGoogleMapsApi({ apiKey, libraries: placesLibraries })");
  expect(googleProviderSource).toContain("setLoadAttempted(true)");
  expect(googleProviderSource).toContain("setLoadSucceeded(true)");
  expect(googleProviderSource).toContain("setMapCreated(true)");
  expect(googleProviderSource).not.toContain('if (status !== "ready")');
});

test("Phase 5.1d Google provider diagnostics are gated and key-safe", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");

  expect(googleProviderSource).toContain('console.info("[GoogleMapProvider] diagnostics"');
  expect(googleProviderSource).toContain("hasApiKey: Boolean(apiKey)");
  expect(googleProviderSource).toContain("totalMarkers: markers.length");
  expect(googleProviderSource).toContain("coordinateMarkers: coordinateMarkers.length");
  expect(googleProviderSource).toContain("containerReady");
  expect(googleProviderSource).toContain("loadAttempted");
  expect(googleProviderSource).toContain("loadSucceeded");
  expect(googleProviderSource).toContain("mapCreated");
  expect(googleProviderSource).toContain("fallbackReason");
  expect(googleProviderSource).not.toContain("apiKey:");
});

test("Phase 5.1e Google map layout fills the route map surface", () => {
  const stylesSource = readRepoFile("src/styles.css");

  expect(stylesSource).toContain(".google-map-surface");
  expect(stylesSource).toContain("display: grid");
  expect(stylesSource).toContain(".google-map-canvas");
  expect(stylesSource).toContain("position: absolute");
  expect(stylesSource).toContain("inset: 0");
  expect(stylesSource).toContain("width: 100%");
  expect(stylesSource).toContain("height: 100%");
  expect(stylesSource).toContain(".google-map-canvas .gm-style");
  expect(stylesSource).toContain(".timeline-workbench .side-panels > .route-panel > .google-map-surface");
  expect(stylesSource).toContain("inset: 0");
  expect(stylesSource).toContain(".route-map");
  expect(stylesSource).toContain("min-height: 220px");
});

test("Phase 5.8b keeps the Map behind a full-height Dayboard glass panel", () => {
  const stylesSource = readRepoFile("src/styles.css");

  expect(stylesSource).toContain(".timeline-workbench .itinerary-panel");
  expect(stylesSource).toContain("grid-area: 1 / 1");
  expect(stylesSource).toContain("--timeline-dayboard-width: clamp(380px, calc(30% + 6px), 550px)");
  expect(stylesSource).toContain("--timeline-dayboard-glass-background: var(--map-glass-bg-fallback)");
  expect(stylesSource).toContain("--timeline-dayboard-glass-background: var(--map-glass-bg)");
  expect(stylesSource).toContain("--timeline-dayboard-glass-border: 1px solid var(--map-glass-border)");
  expect(stylesSource).toContain("--map-glass-bg: rgba(255, 255, 255, 0.4)");
  expect(stylesSource).toContain("--map-glass-border: rgba(255, 255, 255, 0.55)");
  expect(stylesSource).toContain("-webkit-backdrop-filter: blur(var(--map-glass-blur)) saturate(var(--map-glass-saturation))");
  expect(stylesSource).toContain("backdrop-filter: blur(var(--map-glass-blur)) saturate(var(--map-glass-saturation))");
  expect(stylesSource).toContain(".places-search-control");
  expect(stylesSource).toContain("border-radius: 10px");
  expect(stylesSource).toContain("background: rgba(255, 255, 255, 0.85)");
  expect(stylesSource).toContain(".timeline-item");
  expect(stylesSource).toContain(".transport-card");
  expect(stylesSource).toContain(".timeline-workbench .item-form");
  expect(stylesSource).toContain("overflow-y: auto");
  expect(stylesSource).toContain("--board-scrollbar-width: 4px");
  expect(stylesSource).toContain("--board-scrollbar-thumb: color-mix(in srgb, var(--muted) 45%, transparent)");
  expect(stylesSource).toContain("width: 4px");
  expect(stylesSource).toContain("::-webkit-scrollbar-button");
  expect(stylesSource).toContain("padding: 0 6px 5px 10px");
  expect(stylesSource).toContain("scrollbar-gutter: stable");
  expect(stylesSource).toContain("background: transparent");
  expect(stylesSource).toContain(".timeline-workbench:not(.route-collapsed)::before");
  expect(stylesSource).toContain("left: calc(var(--timeline-dayboard-width) + 20px)");
  expect(stylesSource).toContain('div:has(> a[href^="https://maps.google.com/maps?"])');
  expect(stylesSource).toContain("transform: none");
  expect(stylesSource).toContain(".timeline-workbench .side-panels > .route-panel > .google-map-surface");
});

test("Phase 5.8 keeps Timeline card gaps compact and uses library transport icons", () => {
  const appSource = readOwnerSource("src/components/timeline/ItineraryTimeline.jsx");
  const stylesSource = readRepoFile("src/styles.css");
  const transportIconSource = readRepoFile("src/components/timeline/TransportCategoryIcon.jsx");
  const transportCategoriesSource = readRepoFile("src/lib/timelineTransportCategories.js");

  expect(stylesSource).toContain(".timeline {\n  display: grid;\n  gap: 4px");
  expect(stylesSource).toContain(".timeline-sortable-entry.has-flow-attachments {\n  gap: 4px");
  expect(stylesSource).toContain('.timeline[data-dnd-preview="active"] .timeline-sortable-entry');
  expect(stylesSource).toContain("will-change: transform");
  expect(stylesSource).toContain("grid-template-columns: 13px max-content minmax(24px, 1fr)");
  expect(stylesSource).toContain("grid-template-columns: 13px max-content minmax(24px, 1fr);\n  gap: 2px");
  expect(stylesSource).toContain("height: 4px");
  expect(stylesSource).toContain("height: 22px");
  expect(stylesSource).toContain("margin-bottom: -4px");
  expect(stylesSource).toContain("padding: 0 20px 0 30px");
  expect(stylesSource).toContain(".transport-insert-zone::before,\n.transport-insert-zone::after");
  expect(stylesSource).toContain("inset: -4px 0");
  expect(stylesSource).toContain("inset: 2px 0");
  expect(stylesSource).toContain("background: rgba(36, 43, 38, 0.06)");
  expect(stylesSource).toContain("box-shadow: none");
  expect(stylesSource).toContain("transform: translateY(1px)");
  expect(stylesSource).toContain(".transport-insert-icon svg");
  expect(stylesSource).toContain("font-size: 13px");
  expect(stylesSource).toContain("font-weight: 500");
  expect(stylesSource).toContain("border: 1px solid var(--line)");
  expect(stylesSource).toContain("padding: 4px 14px");
  expect(stylesSource).toContain(".transport-card-main strong {\n  font-size: 13px");
  expect(stylesSource).toContain(".transport-icon svg");
  expect(transportIconSource).toContain("function TransportCategoryIcon({ category })");
  expect(appSource).toContain('<span className="transport-insert-icon" aria-hidden="true">');
  expect(transportCategoriesSource).toContain('{ value: "drive", label: "自駕", icon: CarFront }');
  expect(appSource + transportCategoriesSource).not.toContain('icon: "🚗"');
});

test("Phase 5.2 map point warning overlays without resizing the map canvas", () => {
  const routePanelSource = readRepoFile("src/components/map/RoutePanel.jsx");
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const stylesSource = readRepoFile("src/styles.css");

  expect(routePanelSource).toContain("countMissingMapPoints(dayItems)");
  expect(mapPanelSource).toContain("missingMapPointCount = 0");
  expect(googleProviderSource).toContain("missingMapPointCount > 0");
  expect(staticProviderSource).toContain("missingMapPointCount > 0");
  expect(stylesSource).toContain(".map-point-warning");
  expect(stylesSource).toContain("position: absolute");
  expect(stylesSource).toContain("pointer-events: none");
  expect(stylesSource).toContain(".google-map-canvas");
  expect(stylesSource).toContain("height: 100%");
});

test("Phase 5.2 map URL parsing is wired into hidden coordinate persistence only", () => {
  const appSource = readOwnerSource("src/components/timeline/timelineEditorForm.js", "src/components/timeline/timelineEditorFields.jsx");

  expect(appSource).toContain("normalizeMapPointFields(payload)");
  expect(appSource).toContain("latitude: mapPointFields.latitude");
  expect(appSource).toContain("longitude: mapPointFields.longitude");
  expect(appSource).not.toContain('name="latitude"');
  expect(appSource).not.toContain('name="longitude"');
});

test("Phase 5.9 destination editor keeps invalid Map URL feedback inside the expandable point section", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/ItineraryTimeline.jsx",
    "src/components/timeline/timelineEditorFields.jsx",
    "src/components/timeline/useTimelineEditor.jsx",
  );
  const pickerSource = readRepoFile("src/components/timeline/useTimelineMapPointPicker.js");
  const routePanelSource = readRepoFile("src/components/map/RoutePanel.jsx");
  const mapPointSource = readRepoFile("src/lib/mapPoint.js");
  const stylesSource = readRepoFile("src/styles.css");

  expect(appSource).toContain("resolveDestinationMapUrlPoint(submittedForm.map_url");
  expect(appSource).toContain('const [mapUrlError, setMapUrlError] = useState("")');
  expect(appSource).toContain("setMapUrlError(mapUrlValidation.errorMessage)");
  expect(appSource).toContain("setForm(submittedForm)");
  expect(appSource).toContain("return false");
  expect(appSource).toContain("visit-map-url-editor");
  expect(appSource).toContain("visit-map-url-error");
  expect(appSource).toContain("applyMapUrlDraft");
  const applyMapUrlDraftSource = appSource.match(/async function applyMapUrlDraft\(\) \{[\s\S]*?\n  \}/)?.[0] || "";
  expect(applyMapUrlDraftSource).not.toContain("setIsMapPointExpanded(false)");
  expect(pickerSource).toContain("previewMapPoint: mapPointEditorState.previewMapPoint || null");
  expect(appSource).toContain("onMapPointEditorActiveChange?.({ canPick: true, isOpen: true, previewMapPoint })");
  expect(routePanelSource).toContain("const previewDayItems = previewMapPoint?.itemId");
  expect(routePanelSource).toContain("buildRoutePanelStops(buildTimelineVisitDisplayOrder(previewDayItems)");
  expect(appSource).toContain("field-inline-error");
  expect(mapPointSource).toContain("請貼上有效 Map URL");
  expect(mapPointSource).toContain("無法取得有效點位");
  expect(stylesSource).toContain(".visit-map-url-editor");
  expect(stylesSource).toContain(".visit-map-url-error");
  expect(stylesSource).toContain(".field-inline-error");
});

test("Phase 5.2c Google Maps short-link resolver is edge-only and host-limited", () => {
  const appSource = readOwnerSource("src/components/timeline/useTimelineEditor.jsx");
  const mapPointSource = readRepoFile("src/lib/mapPoint.js");
  const resolverSource = readRepoFile("src/lib/googleMapsShortLinkResolver.js");
  const edgeFunctionSource = readRepoFile("supabase/functions/resolve-google-maps-url/index.ts");
  const packageJson = readRepoFile("package.json");

  expect(mapPointSource).toContain("isGoogleMapsShortUrl");
  expect(mapPointSource).toContain('hostname === "maps.app.goo.gl"');
  expect(mapPointSource).toContain('hostname === "goo.gl"');
  expect(mapPointSource).toContain('startsWith("/maps")');
  expect(appSource).toContain("resolveGoogleMapsShortUrl");
  expect(appSource).toContain("setIsResolvingMapUrl(true)");
  expect(appSource).toContain("mapUrlValidation.resolvedByShortLink");
  expect(appSource).toContain("submittedForm.map_url = mapUrlValidation.expandedUrl");
  expect(resolverSource).toContain('GOOGLE_MAPS_SHORT_LINK_FUNCTION = "resolve-google-maps-url"');
  expect(resolverSource).toContain("supabase.functions.invoke");
  expect(edgeFunctionSource).toContain('allowedShortHosts = new Set(["maps.app.goo.gl"])');
  expect(edgeFunctionSource).toContain('"maps.google.com"');
  expect(edgeFunctionSource).toContain('redirect: "manual"');
  expect(edgeFunctionSource).toContain("isAllowedFetchUrl(currentUrl)");
  expect(edgeFunctionSource).not.toContain("service_role");
  expect(edgeFunctionSource).not.toContain("Deno.env");
  expect(packageJson).not.toContain("node-fetch");
});

test("Phase 5.2 focused marker can scroll the active Timeline card without drag rewrites", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/ItineraryTimeline.jsx",
    "src/components/timeline/useTimelineEditor.jsx",
    "src/components/timeline/useTimelineReorder.js",
  );

  expect(appSource).toContain("data-timeline-item-id={item.id}");
  expect(appSource).toContain("scrollIntoView({ block: \"nearest\", behavior: \"smooth\" })");
  expect(appSource).toContain("foreignSameDayDragActive");
  expect(appSource).toContain("autoContinuationPrompt");
  expect(appSource).not.toContain("onDragStart={(event) => onFocusItem");
});

test("Phase 5.3 destination add editor renders after the timeline flow", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/ItineraryTimeline.jsx",
    "src/components/timeline/timelineEditorFields.jsx",
  );
  const addEditorRender = 'data-timeline-add-editor="true"';

  expect(appSource.indexOf(addEditorRender)).toBeGreaterThan(appSource.indexOf("</SortableContext>"));
  expect(appSource.indexOf(addEditorRender)).toBeGreaterThan(appSource.indexOf("tailTransportItem ? ("));
  expect(appSource.indexOf(addEditorRender)).toBeGreaterThan(appSource.indexOf("renderTailTransportInsert(item)"));
  expect(appSource.indexOf("renderVisitEditorForm()", appSource.indexOf(addEditorRender))).toBeGreaterThan(
    appSource.indexOf(addEditorRender),
  );
});

test("Phase 5.3 hotfix scrolls and spaces the bottom add editor", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/ItineraryTimeline.jsx",
    "src/components/timeline/useTimelineEditor.jsx",
    "src/components/timeline/useTimelineReorder.js",
  );
  const stylesSource = readRepoFile("src/styles.css");

  expect(appSource).toContain("newVisitEditorRef");
  expect(appSource).toContain('data-timeline-add-editor="true"');
  expect(appSource).toContain("newVisitEditorRef.current?.scrollIntoView({ block: \"nearest\", behavior: \"smooth\" })");
  expect(appSource).toContain('querySelector(\'input[name="location_name"]\')');
  expect(appSource).toContain("primaryInput?.focus?.({ preventScroll: true })");
  expect(appSource).toContain("autoContinuationPrompt");
  expect(stylesSource).toContain(".timeline-add-editor-anchor");
  expect(stylesSource).toContain("margin-top: 4px");
  expect(stylesSource).toMatch(/\.timeline \.item-form,\s*\.timeline-add-editor-anchor \.item-form \{\s*margin-bottom: 0;/);
});

test("Phase 5.9 destination editor reuses the existing map point picker through a text action", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/timelineEditorFields.jsx",
    "src/components/timeline/useTimelineEditor.jsx",
    "src/demo/DemoApp.jsx",
  );
  const pickerSource = readRepoFile("src/components/timeline/useTimelineMapPointPicker.js");
  const stylesSource = readRepoFile("src/styles.css");

  expect(appSource).toContain("map-point-picker-button");
  expect(appSource).toContain("onStartMapPointPick?.()");
  expect(appSource).toContain("onCancelMapPointPick?.()");
  expect(appSource).toContain('isPickingMapPoint ? "取消選點" : "調整點位"');
  expect(appSource).toContain('isMapSearchReplaceActive ? "取消搜尋" : "搜尋替換"');
  expect(pickerSource).toContain("canPickMapPoint: !isRouteLayoutCollapsed && canEdit");
  expect(appSource).toContain("canPickMapPoint={false}");
  expect(stylesSource).toContain(".map-point-picker-button");
  expect(stylesSource).toContain(".visit-map-point-actions");
});

test("Phase 5.9 visit editor uses compact linked time controls and a draft-only point workflow", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/ItineraryTimeline.jsx",
    "src/components/timeline/timelineEditorFields.jsx",
    "src/components/timeline/useTimelineEditor.jsx",
  );
  const pickerSource = readRepoFile("src/components/timeline/useTimelineMapPointPicker.js");
  const formFieldsSource = readRepoFile("src/components/timeline/TimelineFormFields.jsx");
  const timelineTimeSource = readRepoFile("src/lib/timelineTime.js");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const stylesSource = readRepoFile("src/styles.css");

  expect(appSource).toContain("visit-editor-primary-row");
  expect(appSource).toContain("visit-editor-time-row");
  expect(formFieldsSource).toContain("function OutlinedField");
  expect(formFieldsSource).toContain("function TimelineTypeField");
  expect(formFieldsSource).toContain('<OutlinedMenuField\n      className="visit-type-field"');
  expect(appSource).toContain('<TimelineTypeField value={form.type}');
  expect(appSource).toContain('<OutlinedField className="destination-field" label="目的地">');
  expect(formFieldsSource).toContain('className={`visit-time-field timeline-segmented-time-field${isMenuOpen ? " menu-open" : ""}`}');
  expect(appSource).toContain("<TimelineDurationField");
  expect(appSource).toContain('<FloatingOutlinedField className="full-label visit-note-field" label="備註">');
  expect(appSource).toContain('<OutlinedField className="visit-map-url-editor" invalid={Boolean(mapUrlError)} label="Google Maps URL">');
  expect(appSource).toContain('<div className="form-mode-label">{editingId ? "編輯行程" : "新增行程"}</div>');
  expect(timelineTimeSource).toContain("function normalizeTimelineTimeInput");
  expect(appSource).toContain("normalizeTimelineTimeInput(submittedForm.start_time)");
  expect(appSource).toContain("<TimelineSegmentedTimeField");
  expect(formFieldsSource).toContain("timeline-time-menu");
  expect(appSource).toContain("visit-map-point-toggle");
  expect(appSource).toContain('{includeAlternative ? "更多設定" : "更改地點"}');
  expect(appSource).toContain("visit-settings-heading");
  expect(appSource).toContain("<MapPinPen aria-hidden=\"true\" />");
  expect(appSource).toContain("<Search aria-hidden=\"true\" />");
  expect(appSource).toContain("<span>地圖點位</span>");
  expect(appSource).toContain("<Files aria-hidden=\"true\" />");
  expect(appSource).toContain("<strong>備案</strong>");
  expect(appSource).toContain('"建立備案"');
  expect(appSource).toContain("返回主行程");
  expect(appSource).not.toContain("儲存備案");
  expect(appSource).not.toContain("點擊右下角翻卡建立備案");
  expect(appSource).toContain("<span>Google Map</span>");
  expect(appSource).toContain("<ExternalLink aria-hidden=\"true\" />");
  expect(appSource).not.toContain("visit-map-point-title");
  expect(appSource).toContain("handleDurationWheel");
  expect(appSource).toContain('rows="2"');
  expect(appSource).toContain('onStartMapSearchReplace?.()');
  expect(pickerSource).toContain('source: isMapUrlPoint || !isMapSearchReplaceActive ? "places-details" : "places-replace"');
  expect(googleProviderSource).toContain(': "更改地點"');
  expect(googleProviderSource).toContain("map-search-replace-overlay");
  expect(stylesSource).toContain(".visit-editor-primary-row");
  expect(stylesSource).toContain(".visit-editor-time-row");
  expect(stylesSource).toContain(".outlined-field legend");
  expect(stylesSource).toContain(".outlined-field:focus-within");
  expect(stylesSource).toContain(".outlined-field.invalid");
  expect(stylesSource).not.toMatch(/\.outlined-field legend \{[^}]*background:\s*(?:#fff|white)/s);
  expect(stylesSource).not.toMatch(/\.outlined-field legend \{[^}]*transform:/s);
  expect(stylesSource).toMatch(/\.timeline \.item-form,\s*\.timeline-add-editor-anchor \.item-form \{\s*margin-bottom: 0;/);
  expect(stylesSource).toContain('.timeline-add-editor-anchor .item-form input:not([type="hidden"])');
  expect(stylesSource).toContain(".timeline-add-editor-anchor .item-form .item-form-cancel-button");
  expect(stylesSource).toContain(".timeline-add-editor-anchor .item-form .map-point-picker-button");
  expect(stylesSource).toContain(".visit-map-search-replace-button");
  expect(stylesSource).toMatch(/\.visit-map-search-replace-button,\s*\.visit-maps-link \{\s*background: transparent;/);
  expect(stylesSource).toContain("height: 36px");
  expect(stylesSource).toContain(".visit-note-field textarea");
});

test("Phase 5.3 Formal Google map point picker stays lazy-provider scoped", () => {
  const appSource = readOwnerSource(
    "src/components/timeline/timelineEditorFields.jsx",
    "src/components/timeline/useTimelineEditor.jsx",
  );
  const pickerSource = readRepoFile("src/components/timeline/useTimelineMapPointPicker.js");
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const stylesSource = readRepoFile("src/styles.css");

  expect(appSource).toContain("googleMapsPointUrl(latitude, longitude)");
  expect(appSource).toContain("pickedMapPoint?.pickedAt");
  expect(appSource).toContain("setForm({");
  expect(pickerSource).toContain("document.addEventListener(\"pointerdown\", handleDocumentPointerDown, true)");
  expect(pickerSource).toContain(".google-map-surface");
  expect(pickerSource).toContain(".map-point-picker-button");
  expect(mapPanelSource).toContain("isPickingMapPoint = false");
  expect(mapPanelSource).toContain("mapPointPickFeedback = \"\"");
  expect(mapPanelSource).toContain("onPickMapPoint");
  expect(googleProviderSource).toContain("mapRef.current.addListener(\"click\"");
  expect(googleProviderSource).toContain("onPickMapPoint?.({ latitude, longitude })");
  expect(googleProviderSource).toContain("map-point-picker-hint");
  expect(googleProviderSource).toContain('mapPointPickFeedback === "picked"');
  expect(googleProviderSource).toContain('isPickingMapPoint ? " is-picking-map-point" : ""');
  expect(staticProviderSource).not.toContain("onPickMapPoint");
  expect(staticProviderSource).not.toContain("google.maps");
  expect(stylesSource).toContain(".map-point-picker-hint");
  expect(stylesSource).toContain(".google-map-surface.is-picking-map-point .gm-style *");
  expect(stylesSource).toContain("cursor: crosshair !important");
  expect(stylesSource).toContain("bottom: 24px");
  expect(stylesSource).toContain("pointer-events: none");
});

test("Phase 5.3 destination editor save keeps validated hidden map coordinates in payload", () => {
  const appSource = readOwnerSource("src/components/timeline/useTimelineEditor.jsx");
  const formSource = readRepoFile("src/components/timeline/timelineEditorForm.js");

  expect(appSource).toContain("submittedForm.latitude = mapUrlValidation.point.latitude");
  expect(appSource).toContain("submittedForm.longitude = mapUrlValidation.point.longitude");
  expect(appSource).toContain("buildTimelineItemSubmission({ itemSubmittedForm, currentPairSnapshot, defaultTransportCategory })");
  expect(formSource).toContain("latitude: itemSubmittedForm.latitude ?? null");
  expect(formSource).toContain("longitude: itemSubmittedForm.longitude ?? null");
});

test("Phase 5.3b Google marker focus pans and applies focused marker styling", () => {
  const appSource = readOwnerSource("src/components/timeline/ItineraryTimeline.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  expect(appSource).toContain("if (isPickingMapPoint) return;");
  expect(googleProviderSource).toContain("mapRef.current.panTo(focusedMarker.getPosition())");
  expect(googleProviderSource).toContain("buildDestinationMarkerSvg");
  expect(googleProviderSource).toContain("markerSequenceNumber");
  expect(googleProviderSource).toContain("destinationMarkerIcon");
  expect(googleProviderSource).toContain("marker.setIcon(");
  expect(googleProviderSource).toContain("marker.setZIndex(isFocusedMarker ? 1000");
  expect(googleProviderSource).toContain("const hoverState = { focused: false, hovered: false }");
  expect(googleProviderSource).toContain("hoverState.focused, false, true");
  expect(googleProviderSource).toContain("hoverState.focused, false, false");
  expect(googleProviderSource).toContain("hoverState.focused = isFocusedMarker");
  expect(googleProviderSource).toContain("}, [isPickingMapPoint, isRouteEditMode, markersKey, onFocusItem, status, viewportSignature,");
  expect(googleProviderSource).not.toContain("AdvancedMarkerElement");
  expect(googleProviderSource).not.toContain("markerCluster");
});

test("Phase 5.7b-1 Google provider exposes route edit mode skeleton only in Google map", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const stylesSource = readRepoFile("src/styles.css");

  expect(googleProviderSource).toContain('const [isRouteEditMode, setIsRouteEditMode] = useState(false)');
  expect(googleProviderSource).toContain("function toggleRouteEditMode(event)");
  expect(googleProviderSource).toContain('title={isRouteEditMode ? "退出路線編輯" : "編輯地圖路線"}');
  expect(googleProviderSource).toContain('aria-label={isRouteEditMode ? "退出路線編輯" : "編輯地圖路線"}');
  expect(googleProviderSource).toContain('isRouteEditMode ? <X aria-hidden="true" /> : <Route aria-hidden="true" />');
  expect(googleProviderSource).toContain("map-route-edit-button");
  expect(googleProviderSource).toContain("路線編輯模式");
  expect(googleProviderSource).toContain("routeEditOverlayRect");
  expect(googleProviderSource).toContain("ROUTE_EDIT_ACTIVE_TOP_INSET_PX = 6");
  expect(googleProviderSource).toContain("route-edit-page-overlay-pane");
  expect(googleProviderSource).toContain("createPortal(");
  expect(googleProviderSource).toContain("document.body");
  expect(googleProviderSource).toContain("updateRouteEditOverlayRect");
  expect(googleProviderSource).toContain('closest(".timeline-workbench:not(.route-collapsed)")');
  expect(googleProviderSource).toContain('querySelector(".itinerary-panel")');
  expect(googleProviderSource).toContain("const left = visibleMapLeft(mapElement, mapRect)");
  expect(googleProviderSource).toContain("destinationMarkerIcon(mapsNamespace, marker, index, false, false)");
  expect(googleProviderSource).not.toContain("destinationMarkerIcon(mapsNamespace, marker, index, false, isRouteEditMode)");
  expect(googleProviderSource).toContain('isMapSearchReplaceActive ? "取消搜尋替換" : isPickingMapPoint ? "取消選點" : "離開路線編輯模式"');
  expect(googleProviderSource).toContain("isMapSearchReplaceActive ? exitMapSearchReplace : isPickingMapPoint ? onCancelMapPointPick : exitRouteEditMode");
  expect(googleProviderSource).not.toContain("route-edit-interaction-layer");
  expect(googleProviderSource).toContain('event.key === "Escape"');
  expect(googleProviderSource).toContain('aria-label="清除搜尋" onClick={cancelPlacesSearchInput}');
  expect(googleProviderSource).toContain('aria-label="取消新增地點"');
  expect(googleProviderSource).toContain('googleMarker.addListener("click", event => {\n          if (isPickingMapPoint || isRouteEditMode || isMapAddLocationActive || isMapSearchReplaceActive) return;');
  expect(googleProviderSource).toContain("if (isRouteEditMode) {");
  expect(googleProviderSource).toContain("event?.stop?.();");
  expect(googleProviderSource).toContain("clearPendingPoi();");
  expect(googleProviderSource).toContain("clearPlacesPreview();");
  expect(googleProviderSource).toContain("resetPlacesSearch();");
  expect(googleProviderSource).toContain("if (isPickingMapPointRef.current) onCancelMapPointPickRef.current?.();");
  expect(staticProviderSource).not.toContain("map-route-edit-button");
  expect(staticProviderSource).not.toContain("路線編輯模式");
  expect(staticProviderSource).not.toContain("route-edit-page-overlay-pane");
  expect(stylesSource).toContain(".map-area-tools");
  expect(stylesSource).toContain(".map-route-edit-button.active");
  expect(stylesSource).toContain(".route-edit-page-overlay-pane");
  expect(stylesSource).toContain("position: fixed");
  expect(stylesSource).not.toContain(".google-map-surface.is-route-edit-mode .google-map-canvas");
  expect(stylesSource).not.toContain(".route-edit-interaction-layer");
  expect(stylesSource).toContain(".route-edit-mode-banner");
});

test("Phase 5.5 Google map area custom point add flow stays provider scoped", () => {
  const appSource = readOwnerSource("src/components/timeline/useTimelineEditor.jsx");
  const editorFormSource = readRepoFile("src/components/timeline/timelineEditorForm.js");
  const pickerSource = readRepoFile("src/components/timeline/useTimelineMapPointPicker.js");
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const stylesSource = readRepoFile("src/styles.css");

  expect(pickerSource).toContain("const [mapPickingMode, setMapPickingMode] = useState(null)");
  expect(pickerSource).toContain('setMapPickingMode(mode === "map-add" ? "map-add" : "editor")');
  expect(pickerSource).toContain("source: mapPickingMode || \"editor\"");
  expect(appSource).toContain('if (pickedMapPoint.source === "map-add")');
  expect(appSource).toContain("void openNewItem(pickedMapPoint)");
  expect(appSource).toContain("const nextForm = buildNewVisitForm({");
  expect(editorFormSource).toContain("latitude: hasPoint ? latitude : null");
  expect(editorFormSource).toContain("longitude: hasPoint ? longitude : null");
  expect(editorFormSource).toContain('String(initialPoint?.googleMapsUri || "").trim() || googleMapsPointUrl(latitude, longitude)');
  expect(appSource).toContain("onMapPointEditorActiveChange?.({ canPick: Boolean(isOpen && !isTransportEditor), isOpen })");
  expect(pickerSource).toContain("!mapPointEditorState.isOpen || mapPointEditorState.canPick");
  expect(mapPanelSource).toContain("mapPickingMode = null");
  expect(googleProviderSource).toContain("map-area-tools");
  expect(googleProviderSource).not.toContain("map-area-point-button");
  expect(googleProviderSource).toContain("if (isMapAddLocationActive) showPlacesPreview({ latitude, longitude });");
  expect(googleProviderSource).toContain('mapPickingMode === "map-add"');
  expect(staticProviderSource).not.toContain("map-area-point-button");
  expect(staticProviderSource).not.toContain("map-area-tools");
  expect(staticProviderSource).not.toContain("onStartMapPointPick");
  expect(stylesSource).toContain(".map-add-location-cancel-button");
  expect(stylesSource).toContain(".map-area-tools");
  expect(stylesSource).toContain("top: 68px");
  expect(stylesSource).toContain("left: 20px");
});

test("Phase 5.4 renders simple Google route lines and Timeline sequence badges", () => {
  const appSource = readOwnerSource("src/components/timeline/ItineraryTimeline.jsx");
  const markerSource = readRepoFile("src/lib/timelineMapMarkers.js");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const stylesSource = readRepoFile("src/styles.css");

  expect(markerSource).toContain("destinationSequence += 1");
  expect(markerSource).toContain("sequenceNumber: destinationSequence");
  expect(markerSource).toContain("isTransportationCard(item)");
  expect(markerSource).not.toContain('type === "transport"');
  expect(appSource).toContain("destination-sequence-badge");
  expect(appSource).toContain("{index + 1}");
  expect(stylesSource).toContain(".destination-sequence-badge");
  expect(stylesSource).toContain("position: absolute");
  expect(stylesSource).toContain("top: 5px");
  expect(stylesSource).toContain("left: 7px");
  expect(stylesSource).toContain("color: rgb(83 83 83 / 55%)");
  expect(stylesSource).toContain("font-size: 12px");
  expect(stylesSource).toContain("font-weight: 500");
  expect(stylesSource).toContain("pointer-events: none");
  expect(appSource).not.toContain("timeline-destination-sequence");
  expect(googleProviderSource).toContain("routeLineRef");
  expect(googleProviderSource).toContain("new mapsNamespace.Polyline");
  expect(googleProviderSource).toContain("path: fullRoutePath(routeSegments, customRoutePointsRef.current)");
  expect(googleProviderSource).toContain("strokeColor: designColors.accent");
  expect(googleProviderSource).toContain("clickable: false");
  expect(googleProviderSource).toContain("markerSequenceNumber(marker");
  expect(staticProviderSource).not.toContain("Polyline");
  expect(googleProviderSource).not.toContain("Directions");
  expect(googleProviderSource).not.toContain("Routes");
});

test("Phase 5.8a uses a compact custom numbered destination marker", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const markerVisualSource = readRepoFile("src/lib/mapMarkerVisuals.js");
  const markerSource = readRepoFile("src/lib/timelineMapMarkers.js");

  expect(googleProviderSource).toContain("destinationMarkerIcon");
  expect(googleProviderSource).toContain("buildDestinationMarkerSvg");
  expect(googleProviderSource).toContain("marker?.markerColor");
  expect(googleProviderSource).toContain("timelineTypeMarkerTextColor");
  expect(googleProviderSource).toContain("setIcon(");
  expect(markerVisualSource).toContain("DESTINATION_MARKER_TRIANGLE_PATH");
  expect(markerVisualSource).toContain('M 4.5 25.2 L 27.5 25.2 L 16 38 Z');
  expect(markerVisualSource).toContain("const DESTINATION_MARKER_RADIUS = 13");
  expect(markerVisualSource).toContain("const DESTINATION_MARKER_CENTER_Y = 18.5");
  expect(markerVisualSource).toContain('textColor = timelineTypeMarkerTextColor("attraction")');
  expect(markerVisualSource).toContain('fillColor = timelineTypeMarkerFillColor("attraction")');
  expect(markerVisualSource).toContain("stroke=\"${markerStrokeColor}\"");
  expect(markerVisualSource).toContain("fill=\"${focusedInnerColor}\"");
  expect(markerVisualSource).toContain("font-size=\"${fontSize}\"");
  expect(markerVisualSource).toContain('font-weight=\"900\"');
  expect(markerVisualSource).toContain('stroke-width=\"0.2\"');
  expect(markerVisualSource).toContain('fill=\"${focusedTextColor}\"');
  expect(markerSource).toContain("markerColor: timelineTypeMarkerColor(category)");
  expect(markerSource).toContain("markerFillColor: timelineTypeMarkerFillColor(category)");
  expect(markerSource).toContain("markerTextColor: timelineTypeMarkerTextColor(category)");
  expect(googleProviderSource).not.toContain("focusedMarkerIcon");
});

test("Phase 5.7b-2 Google route edit mode supports local segment custom points only", () => {
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const packageJson = readRepoFile("package.json");

  expect(MAX_CUSTOM_ROUTE_POINTS_PER_SEGMENT).toBe(5);
  expect(googleProviderSource).toContain("MAX_CUSTOM_ROUTE_POINTS_PER_SEGMENT");
  expect(googleProviderSource).toContain("ROUTE_EDIT_HIT_STROKE_WEIGHT = 22");
  expect(googleProviderSource).toContain("ROUTE_EDIT_SUPPRESS_LINE_CLICK_MS = 250");
  expect(googleProviderSource).toContain("function routeSegmentKey(fromMarker, toMarker)");
  expect(googleProviderSource).toContain("return `${fromMarker.itemId}:${toMarker.itemId}`");
  expect(googleProviderSource).toContain("function buildRouteSegments(markers)");
  expect(googleProviderSource).toContain("function routeSegmentPath(segment, customRoutePointsBySegment)");
  expect(googleProviderSource).toContain("function routeSubSegments(segment, customPoints = [])");
  expect(googleProviderSource).toContain("insertIndex: index");
  expect(googleProviderSource).toContain('function routeEditHandleIcon(mapsNamespace, remoteUserColor = "")');
  expect(googleProviderSource).toContain('const safeRemoteColor = /^#[0-9a-f]{6}$/i.test(remoteUserColor) ? remoteUserColor : ""');
  expect(googleProviderSource).toContain('stroke="${safeRemoteColor}"');
  expect(googleProviderSource).toContain('filter="url(#remote-glow)"');
  expect(googleProviderSource).toContain("const canvasSize = safeRemoteColor ? 20 : 14");
  expect(googleProviderSource).toContain("const center = canvasSize / 2");
  expect(googleProviderSource).toContain('fill="${designColors.primary}"');
  expect(googleProviderSource).toContain("encodeURIComponent(svg)");
  expect(googleProviderSource).toContain("new PointConstructor(center, center)");
  expect(googleProviderSource).toContain("new SizeConstructor(canvasSize, canvasSize)");
  expect(googleProviderSource).toContain('const [customRoutePointsBySegment, setCustomRoutePointsBySegment] = useState({})');
  expect(googleProviderSource).toContain("if (currentPoints.length >= MAX_CUSTOM_ROUTE_POINTS_PER_SEGMENT) return");
  expect(googleProviderSource).toContain("function insertRouteCustomPoint(segmentKey, insertIndex, point)");
  expect(googleProviderSource).toContain("...currentPoints.slice(0, safeInsertIndex)");
  expect(googleProviderSource).toContain("...currentPoints.slice(safeInsertIndex)");
  expect(googleProviderSource).toContain("routeSubSegments(segment, customPoints).map((subSegment)");
  expect(googleProviderSource).toContain("path: subSegment.path");
  expect(googleProviderSource).toContain("strokeOpacity: 0.01");
  expect(googleProviderSource).toContain("insertRouteCustomPoint(segment.key, subSegment.insertIndex, { lat, lng })");
  expect(googleProviderSource).toContain("draggable: !isLockedByRemote");
  expect(googleProviderSource).toContain('marker.addListener?.("mousedown"');
  expect(googleProviderSource).toContain("function suppressRouteLineClick()");
  expect(googleProviderSource).toContain("if (Date.now() < routeEditSuppressLineClickUntilRef.current) return");
  expect(googleProviderSource).toContain('marker.addListener?.("drag"');
  expect(googleProviderSource).toContain("applyRouteLinePath(nextCustomPoints)");
  expect(googleProviderSource).toContain('marker.addListener?.("dragend"');
  expect(googleProviderSource).toContain("const lastDragEndedAt = Date.now()");
  expect(googleProviderSource).toContain("updateRouteCustomPoint(segment.key, point.id, { lat, lng })");
  expect(googleProviderSource).toContain('marker.addListener?.("click"');
  expect(googleProviderSource).toContain("removeRouteCustomPoint(segment.key, point.id)");
  expect(googleProviderSource).toContain("if (!isRouteEditMode || status !== \"ready\"");
  expect(staticProviderSource).not.toContain("map-route-edit-button");
  expect(staticProviderSource).not.toContain("customRoutePointsBySegment");
  expect(packageJson).not.toContain("@react-google-maps");
});

test("Phase 5.7b-3 persists route overrides with guarded cleanup and Google-only editing", () => {
  const appSource = readOwnerSource(
    "src/app/FormalWorkspace.jsx",
    "src/app/useTripSubscription.js",
    "src/components/map/useRouteWorkspace.js",
  );
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const staticProviderSource = readRepoFile("src/components/map/providers/StaticMapProvider.jsx");
  const stylesSource = readRepoFile("src/styles.css");
  const migrationSource = readRepoFile("supabase/migrations/20260708063744_add_itinerary_route_overrides.sql");

  expect(migrationSource).toContain("create table if not exists public.itinerary_route_overrides");
  expect(migrationSource).toContain("points_json jsonb not null default '[]'::jsonb");
  expect(migrationSource).toContain("unique (trip_id, day_index, from_item_id, to_item_id)");
  expect(migrationSource).toContain("alter table public.itinerary_route_overrides enable row level security");
  expect(migrationSource).toContain("app_private.can_read_trip(trip_id, auth.uid())");
  expect(migrationSource).toContain("app_private.can_edit_trip(trip_id, auth.uid())");
  expect(migrationSource).toContain("touch_itinerary_route_overrides_updated_at");

  const stops = [
    { itemId: "visit-a" },
    { itemId: "visit-b" },
    { itemId: "visit-c" },
  ];
  const validKeys = validRouteSegmentKeysFromStops(stops);
  expect(validKeys.has(routeOverrideSegmentKey("visit-a", "visit-b"))).toBe(true);
  expect(validKeys.has(routeOverrideSegmentKey("visit-b", "visit-c"))).toBe(true);
  expect(routeOverridesToSegmentMap([
    { from_item_id: "visit-a", to_item_id: "visit-b", points_json: [{ lat: 1, lng: 2 }] },
    { from_item_id: "visit-a", to_item_id: "visit-c", points_json: [{ lat: 3, lng: 4 }] },
    { from_item_id: "visit-b", to_item_id: "visit-c", points_json: [] },
  ], validKeys)).toEqual({
    "visit-a:visit-b": [{ id: "legacy-0-1-2", lat: 1, lng: 2 }],
  });

  expect(appSource).toContain('const [routeOverrides, setRouteOverrides] = useState([])');
  expect(appSource).toContain("loadRouteOverrides(activeTripId, activeDay)");
  expect(appSource).toContain("const changedRouteEndpointIds = nextItems.reduce((changedIds, item) =>");
  expect(appSource).toContain("if (changedRouteEndpointIds.length)");
  expect(appSource).toContain("!changedRouteEndpointIds.includes(override.from_item_id)");
  expect(appSource).toContain("const routeOverrideLoadRequestRef = useRef(0)");
  expect(appSource).toContain("const routeOverrideLoadTargetRef = useRef({ dayIndex: null, tripId: null })");
  expect(appSource).toContain("const requestId = ++routeOverrideLoadRequestRef.current");
  expect(appSource).toContain("if (!isCurrentRouteOverrideRequest()) return []");
  expect(appSource).toContain('from("itinerary_route_overrides")');
  expect(appSource).toContain('from("itinerary_route_override_nodes")');
  expect(appSource).toContain('.eq("node_key", operation.node.id)');
  expect(appSource).toContain('.eq("node_key", operation.nodeId)');
  expect(appSource).toContain('points_json: nextPoints');
  expect(appSource).not.toContain('{ onConflict: "trip_id,day_index,from_item_id,to_item_id" }');
  expect(appSource).not.toContain("points_json: [segment.from");
  expect(appSource).toContain("routeOverridePointsEqual(requestedPoints, baselinePoints)");
  expect(appSource).toContain("return { ok: false, points: baselinePoints }");
  expect(appSource).toContain("路線保存失敗，已還原。");
  expect(appSource).toContain("!activeDayRouteSegmentKeys.has(routeOverrideSegmentKey");
  expect(appSource).toContain('in("from_item_id", changedItemIds)');
  expect(appSource).toContain('in("to_item_id", changedItemIds)');
  expect(appSource).toContain("routeOverrideCoordinateSnapshotRef");
  expect(appSource).toContain("routeOverridePointsBySegment={activeRouteOverridePointsBySegment}");
  expect(appSource).toContain("onSaveRouteOverride={saveRouteOverrideChange}");

  expect(mapPanelSource).toContain("routeOverridePointsBySegment = {}");
  expect(mapPanelSource).toContain("onRouteOverrideChange");
  expect(googleProviderSource).toContain("routeOverridePointsBySegment = {}");
  expect(googleProviderSource).toContain("persistRouteCustomPoints");
  expect(googleProviderSource).toContain("if (result?.points) setRouteSegmentPoints(segmentKey, result.points)");
  expect(googleProviderSource).toContain("routeOverrideSaveError");
  expect(stylesSource).toContain(".route-edit-save-error");
  expect(staticProviderSource).not.toContain("routeOverridePointsBySegment");
  expect(staticProviderSource).not.toContain("itinerary_route_overrides");
});

test("Phase 5.7b-3 keeps an override when a reordered day preserves its adjacent item IDs", () => {
  const appSource = readOwnerSource("src/components/map/useRouteWorkspace.js");
  const routeOverridesSource = readRepoFile("src/lib/routeOverrides.js");
  const reorderedItems = [{ id: "visit-d" }, { id: "visit-a" }, { id: "visit-b" }, { id: "visit-c" }];
  const validKeys = validRouteSegmentKeysFromItems(reorderedItems);
  const overrides = [
    { from_item_id: "visit-b", to_item_id: "visit-c", points_json: [{ id: "node-p1", lat: 35.01, lng: 135.77 }] },
    { from_item_id: "visit-c", to_item_id: "visit-d", points_json: [{ id: "node-p2", lat: 35.02, lng: 135.78 }] },
  ];

  expect(validKeys.has(routeOverrideSegmentKey("visit-b", "visit-c"))).toBe(true);
  expect(validKeys.has(routeOverrideSegmentKey("visit-c", "visit-d"))).toBe(false);
  expect(routeOverridesToSegmentMap(overrides, validKeys)).toEqual({
    "visit-b:visit-c": [{ id: "node-p1", lat: 35.01, lng: 135.77 }],
  });
  expect(routeOverridesSource).toContain("function validRouteSegmentKeysFromItems(items = [])");
  expect(appSource).toContain("validRouteSegmentKeysFromItems(sortedVisitItems(dayItems))");
  expect(appSource).not.toContain("validRouteSegmentKeysFromStops(activeDayRouteStops)");
});

test("Phase 5.7c-1 collaborates on Google route nodes without a same-day Timeline lock", () => {
  const appSource = readOwnerSource(
    "src/app/FormalWorkspace.jsx",
    "src/app/TripWorkspace.jsx",
    "src/components/map/routeCollaboration.js",
    "src/components/map/useRouteWorkspace.js",
  );
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");
  const routeOverridesSource = readRepoFile("src/lib/routeOverrides.js");
  const nodeMigrationSource = readRepoFile("supabase/migrations/20260710125337_add_itinerary_route_override_nodes.sql");
  const routeRealtimeMigrationSource = readRepoFile("supabase/migrations/20260712033758_add_route_tables_to_realtime.sql");

  expect(appSource).toContain("timeline-route-edit:${activeTripId}:${activeDay}");
  expect(appSource).toContain('event: "route-edit-update"');
  expect(appSource).toContain("routeEditMode");
  expect(appSource).toContain("routeEditCollaboration");
  expect(appSource).toContain("remoteRouteEditUpdates");
  expect(appSource).toContain("routeEditBroadcastThrottleMs = 120");
  expect(appSource).toContain("routeEditPresenceHeartbeatMs = 32000");
  expect(appSource).toContain("routeEditNodeLockStaleMs = 12000");
  expect(appSource).toContain('get("debugRouteCollab") === "1"');
  expect(appSource).toContain("[route-edit-collab]");
  expect(appSource).toContain("routeEditPresenceStatusRef");
  expect(appSource).toContain("routeEditChannelReady");
  expect(appSource).toContain("routeEditRecoveryGeneration");
  expect(appSource).toContain("routeEditChannelMetadataRef");
  expect(appSource).toContain("routeEditChannelRecoveryRef");
  expect(appSource).toContain("routeEditChannelVersion");
  expect(appSource).toContain("requestRouteEditChannelRecovery");
  expect(appSource).toContain("pendingReplayEvent");
  expect(appSource).toContain('routeEditCollaborationDebug("channel created"');
  expect(appSource).toContain('routeEditCollaborationDebug("recovery requested"');
  expect(appSource).toContain('routeEditCollaborationDebug("replacement channel created"');
  expect(appSource).toContain('routeEditCollaborationDebug("pending broadcast replayed"');
  expect(appSource).toContain('routeEditCollaborationDebug("broadcast send"');
  expect(appSource).toContain('routeEditCollaborationDebug("subscribe status"');
  expect(appSource).toContain('routeEditCollaborationDebug("presence synced"');
  expect(appSource).toContain("latestPresenceBySession");
  expect(appSource).toContain("editorUsers");
  expect(appSource).toContain('ensureRouteEditChannelHealth("presence-heartbeat")');
  expect(appSource).toContain('recoverOnForeground("visibility-visible")');
  expect(appSource).toContain('recoverOnForeground("window-focus")');
  expect(appSource).toContain('recoverOnForeground("window-online")');
  expect(appSource).toContain('routeEditCollaborationDebug("replacement resync started"');
  expect(appSource).toContain('routeEditCollaborationDebug("replacement resync complete"');
  expect(appSource).toContain("void loadRouteOverrides(activeTripId, activeDay).finally");
  expect(appSource).toContain("routeEditRemoteMoveVersionRef");
  expect(appSource).toContain("incomingVersion <= previousVersion");
  expect(appSource).toContain("eventVersion: ++broadcast.eventVersion");
  expect(appSource).toContain("setRemoteRouteEditUpdates((current) => ({");
  expect(appSource).toContain("setRemoteRouteEditNodeLocks((current) => ({");
  expect(appSource).toContain('["node-drag-start", "node-drag-move"].includes(payload.phase)');
  expect(appSource).toContain('["node-drag-end", "node-delete"].includes(payload.phase)');
  expect(appSource).toContain('const remoteUpdateSlot = payload.phase === "node-drag-start" ? "ownership" : "position"');
  expect(appSource).toContain("[`${payload.segmentKey}:${payload.nodeId}:${remoteUpdateSlot}`]: remoteUpdate");
  expect(appSource).toContain("const isDragMove = event.phase === \"node-drag-move\"");
  expect(appSource).toContain("if (!isDragMove) {");
  expect(appSource).toContain("if (routeEditLocalStateRef.current.isEditing) {");
  expect(appSource).toContain("publishRouteEditPresence(routeEditLocalStateRef.current)");
  expect(appSource).not.toContain("publishRouteEditPresence(nextState)");
  expect(appSource).not.toContain("routeEditSameDayReadonly");
  expect(mapPanelSource).toContain("onRouteEditCollaborationEvent");
  expect(mapPanelSource).toContain("onRouteEditPresenceChange");
  expect(googleProviderSource).toContain("function newRouteNodeId()");
  expect(googleProviderSource).toContain("node-drag-start");
  expect(googleProviderSource).toContain("node-drag-move");
  expect(googleProviderSource).toContain("node-drag-end");
  expect(googleProviderSource).toContain("node-add");
  expect(googleProviderSource).toContain("node-delete");
  expect(googleProviderSource).toContain("draggable: !isLockedByRemote && routeEditChannelReadyRef.current");
  expect(googleProviderSource).toContain('record.marker?.setIcon?.(routeEditHandleIcon(window.google?.maps, isLockedByRemote ? nodeLock.color : ""))');
  expect(googleProviderSource).toContain('icon: routeEditHandleIcon(mapsNamespace, isLockedByRemote ? nodeLock.color : "")');
  expect(appSource).toContain("timelineCollaboratorColorKey(payload.userId, payload.sessionId)");
  expect(googleProviderSource).toContain("const routeEditNodeLocksRef = useRef({})");
  expect(googleProviderSource).toContain("const routeEditChannelReadyRef");
  expect(googleProviderSource).toContain("routeEditCollaboration.recoveryGeneration");
  expect(googleProviderSource).toContain("isChannelReady && !isLockedByRemote");
  expect(googleProviderSource).toContain("const remoteRoutePreviewBySegmentRef = useRef({})");
  expect(googleProviderSource).toContain("function mergeRemoteRoutePreview(pointsBySegment = {})");
  expect(googleProviderSource).toContain("function mergeLocalRouteDragPreview(pointsBySegment = {})");
  expect(googleProviderSource).toContain("routeEditCollaboration.remoteUpdates || {}");
  expect(googleProviderSource).toContain("Number(left?.receiptId || 0) - Number(right?.receiptId || 0)");
  expect(googleProviderSource).toContain("routeEditRemoteAppliedReceiptRef");
  expect(googleProviderSource).toContain("const ownsNodePosition = (activeDrag.isDragging &&");
  expect(googleProviderSource).toContain("const routeEditPendingCommitsRef = useRef(new Map())");
  expect(googleProviderSource).toContain("routeEditPendingCommitsRef.current.forEach((pendingCommit, commitKey)");
  expect(googleProviderSource).toContain("const routeEditAuthoritativeSegmentKeysRef = useRef(new Set())");
  expect(googleProviderSource).toContain("const invalidatedSegmentKeys = new Set(");
  expect(googleProviderSource).toContain("invalidatedSegmentKeys.forEach((segmentKey) => delete nextRemotePreviews[segmentKey])");
  expect(googleProviderSource).toContain("invalidatedSegmentKeys.has(pendingCommit.segmentKey)");
  expect(googleProviderSource).toContain("point.lat === pendingCommit.node.lat");
  expect(googleProviderSource).toContain("const deferredPreview = remoteRoutePreviewBySegmentRef.current[pendingCommit.segmentKey]?.[pendingCommit.nodeId]");
  expect(googleProviderSource).toContain("const remoteOwnerTookOverPendingNode = routeEditPendingCommitsRef.current.has(commitKey)");
  expect(googleProviderSource).toContain("if (remoteOwnerTookOverPendingNode)");
  expect(googleProviderSource).toContain("routeEditPendingCommitsRef.current.set(commitKey");
  expect(googleProviderSource).toContain("const pendingCommit = routeEditPendingCommitsRef.current.get(commitKey)");
  expect(googleProviderSource).toContain("routeEditPendingCommitsRef.current.delete(commitKey)");
  expect(googleProviderSource).toContain('if (update.phase === "node-delete")');
  expect(googleProviderSource).toContain("if (!nodeStillExists) return result");
  expect(googleProviderSource).toContain("customRoutePointsRef.current = nextPointsBySegment");
  expect(googleProviderSource).toContain("if (ownsNodePosition) return;");
  expect(googleProviderSource).toContain("if (result?.ok === false || !hasFinalPosition)");
  expect(googleProviderSource).toContain("const onRouteEditPresenceChangeRef = useRef(onRouteEditPresenceChange)");
  expect(googleProviderSource).toContain("onRouteEditPresenceChangeRef.current?.({ isEditing: true })");
  expect(googleProviderSource).toContain("onRouteEditPresenceChangeRef.current?.({ isEditing: false })");
  expect(googleProviderSource).not.toContain("}, [isPickingMapPoint, isRouteEditMode, onCancelMapPointPick, onRouteEditPresenceChange]);");
  expect(googleProviderSource).toContain("changedHandle.marker?.setPosition?.({ lat: update.node.lat, lng: update.node.lng })");
  expect(googleProviderSource).toContain('update.phase === "node-add" || update.phase === "node-delete"');
  expect(googleProviderSource).toContain("const customPoints = customRoutePointsRef.current[segment.key] || []");
  expect(googleProviderSource).not.toContain("routeEditCollaboration.nodeLocks, status]);");
  expect(googleProviderSource).not.toContain("nodes: nextPoints");
  expect(googleProviderSource).not.toContain("nodes: nextSegmentPoints");
  expect(googleProviderSource).toContain('{ phase: "node-drag-move", node, nodeId: point.id');
  expect(appSource).toContain("正在編輯地圖路線");
  expect(routeOverridesSource).toContain("legacy-${normalized.length}-${lat}-${lng}");
  expect(routeOverridesSource).toContain("point?.orderKey ?? point?.order_key");
  expect(appSource).toContain("operation?.type");
  expect(appSource).toContain('operation?.type !== "delete" && routeOverridePointsEqual(requestedPoints, baselinePoints)');
  expect(appSource).toContain("must still issue the");
  expect(appSource).toContain("idempotent node DELETE");
  expect(appSource).toContain("failurePoints = nodeRowsToPoints(latestNodeRows)");
  expect(appSource).toContain("return { ok: false, points: failurePoints }");
  expect(appSource).toContain('from("itinerary_route_override_nodes")');
  expect(appSource).toContain("nodeRowsToPoints");
  expect(appSource).not.toContain("latestPoints.map");
  expect(nodeMigrationSource).toContain("create table if not exists public.itinerary_route_override_nodes");
  expect(nodeMigrationSource).toContain("unique (route_override_id, node_key)");
  expect(routeRealtimeMigrationSource).toContain("alter table public.itinerary_route_overrides replica identity full");
  expect(routeRealtimeMigrationSource).toContain("alter table public.itinerary_route_override_nodes replica identity full");
  expect(routeRealtimeMigrationSource).toContain("alter publication supabase_realtime add table public.itinerary_route_overrides");
  expect(routeRealtimeMigrationSource).toContain("alter publication supabase_realtime add table public.itinerary_route_override_nodes");
  expect(nodeMigrationSource).toContain("enforce_itinerary_route_override_node_limit");
  expect(nodeMigrationSource).toContain("pg_advisory_xact_lock");
  expect(nodeMigrationSource).toContain("alter table public.itinerary_route_override_nodes enable row level security");
  expect(nodeMigrationSource).toContain("app_private.can_read_trip(route_override.trip_id, (select auth.uid()))");
  expect(nodeMigrationSource).toContain("app_private.can_edit_trip(route_override.trip_id, (select auth.uid()))");
  expect(nodeMigrationSource).toContain("itinerary_route_override_nodes_created_by_idx");
  expect(nodeMigrationSource).toContain("itinerary_route_override_nodes_updated_by_idx");
  expect(nodeMigrationSource).toContain("jsonb_array_elements(route_override.points_json) with ordinality");
  expect(nodeMigrationSource).toContain("touch_itinerary_route_override_from_node");
});

test("Phase 5.1e Google map preserves user-adjusted viewport until the day or markers change", () => {
  const appSource = readOwnerSource("src/app/TripWorkspace.jsx");
  const mapPanelSource = readRepoFile("src/components/map/MapPanel.jsx");
  const googleProviderSource = readRepoFile("src/components/map/providers/GoogleMapProvider.lazy.jsx");

  expect(appSource).toContain("viewportKey={`formal-day:${activeDay}`}");
  expect(mapPanelSource).toContain('viewportKey = "default"');
  expect(mapPanelSource).toContain("viewportKey,");
  expect(googleProviderSource).toContain("userChangedViewportRef");
  expect(googleProviderSource).toContain("autoViewportSignatureRef");
  expect(googleProviderSource).toContain("map.addListener(\"dragstart\"");
  expect(googleProviderSource).toContain("map.addListener(\"zoom_changed\"");
  expect(googleProviderSource).toContain("if (!userChangedViewportRef.current)");
  expect(googleProviderSource).toContain("runProgrammaticViewportUpdate");
  expect(googleProviderSource).toContain("autoViewportSignatureRef.current !== viewportSignature");
});

test("Phase 5.1a wires Demo RoutePanel through explicit demo mode", () => {
  const appSource = readOwnerSource(
    "src/app/TripWorkspace.jsx",
    "src/demo/DemoApp.jsx",
  );
  const routePanelSource = readRepoFile("src/components/map/RoutePanel.jsx");

  expect(appSource).toContain('mode="demo"');
  expect(appSource).toContain('mode="formal"');
  expect(routePanelSource).toContain("mode={mode}");
});
