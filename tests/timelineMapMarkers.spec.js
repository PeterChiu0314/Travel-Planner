import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { buildDayMapMarkers } from "../src/lib/timelineMapMarkers.js";
import { buildDestinationMarkerSvg } from "../src/lib/mapMarkerVisuals.js";
import { timelineTypeMarkerTextColor } from "../src/lib/timelineTypeStyles.js";

const repoRoot = process.cwd();

function readDemoTrip() {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, "src/demo-kyoto-trip.json"), "utf8"));
}

test("Phase 4.9a builds provider-neutral markers for destination items", () => {
  const markers = buildDayMapMarkers([
    {
      id: "visit-a",
      item_type: "visit",
      title: "Fushimi Inari",
      location_name: "Fushimi Inari Taisha",
      start_time: "08:30:00",
      end_time: "09:10:00",
      description: "Walk to the shrine",
      address: "68 Fukakusa Yabunouchicho",
      map_url: "https://maps.example/visit-a",
      latitude: "34.9671",
      longitude: "135.7727",
      day_index: "1",
      sort_order: "20",
    },
  ]);

  expect(markers).toEqual([
    {
      id: "map-marker:visit-a",
      itemId: "visit-a",
      itemType: "destination",
      title: "Fushimi Inari",
      locationName: "Fushimi Inari Taisha",
      startTime: "08:30:00",
      endTime: "09:10:00",
      note: "Walk to the shrine",
      address: "68 Fukakusa Yabunouchicho",
      mapUrl: "https://maps.example/visit-a",
      latitude: 34.9671,
      longitude: 135.7727,
      hasCoordinates: true,
      coordinateSource: "stored",
      provider: null,
      providerPlaceId: null,
      category: "attraction",
      markerColor: "#896c4d",
      markerFillColor: "#ebe5de",
      markerTextColor: "#654e37",
      sequenceNumber: 1,
      dayIndex: 1,
      sortOrder: 20,
    },
  ]);
});

test("Phase 5.8a maps destination marker colors from the existing Timeline card type", () => {
  const markers = buildDayMapMarkers([
    { id: "attraction", item_type: "visit", type: "attraction", location_name: "A", map_url: "https://maps.example/a" },
    { id: "hotel", item_type: "visit", type: "hotel", location_name: "B", map_url: "https://maps.example/b" },
    { id: "transport-place", item_type: "visit", type: "transport", location_name: "C", map_url: "https://maps.example/c" },
    { id: "unknown", item_type: "visit", type: "unknown", location_name: "D", map_url: "https://maps.example/d" },
  ]);

  expect(markers.map((marker) => marker.category)).toEqual(["attraction", "hotel", "transport", "attraction"]);
  expect(markers.map((marker) => marker.markerColor)).toEqual(["#896c4d", "#b871c6", "#68b3b6", "#896c4d"]);
  expect(markers.map((marker) => marker.markerFillColor)).toEqual(["#ebe5de", "#f0e2f3", "#dff1f1", "#ebe5de"]);
  expect(markers.map((marker) => marker.markerTextColor)).toEqual(["#654e37", "#73457d", "#356f72", "#654e37"]);
});

test("Phase 5.8 maps marker number colors from the semantic type palette", () => {
  expect(["attraction", "food", "hotel", "transport", "note"].map(timelineTypeMarkerTextColor)).toEqual([
    "#654e37",
    "#8e3f3f",
    "#73457d",
    "#356f72",
    "#545454",
  ]);
});

test("Phase 5.8a focused marker uses the category color with white focus styling", () => {
  const svg = buildDestinationMarkerSvg({
    color: "#dd7373",
    fillColor: "#fae3e3",
    textColor: "#8e3f3f",
    focused: true,
  });

  expect(svg).toContain('stroke="#ffffff" stroke-width="2.4" stroke-opacity="0.24"');
  expect(svg).toContain('fill="#dd7373" stroke="#ffffff" stroke-width="2.6"');
  expect(svg).toContain('fill="#ffffff" stroke="#ffffff" stroke-width="0.2"');
  expect(svg).not.toContain('fill="#fae3e3"');
  expect(svg).not.toContain('fill="#8e3f3f"');
});

test("Phase 4.9a excludes transportation cards and keeps marker order", () => {
  const markers = buildDayMapMarkers([
    { id: "visit-a", item_type: "visit", location_name: "A", map_url: "https://maps.example/a" },
    { id: "transport-a-b", item_type: "transport", title: "Train", from_item_id: "visit-a", to_item_id: "visit-b" },
    { id: "visit-b", item_type: "visit", location_name: "B", map_url: "https://maps.example/b" },
    { id: "transport-b-c", item_type: "transport", type: "transport", title: "Bus" },
    { id: "visit-c", type: "hotel", title: "Hotel C", location: "C", map_url: "https://maps.example/c" },
  ]);

  expect(markers.map((marker) => marker.itemId)).toEqual(["visit-a", "visit-b", "visit-c"]);
  expect(markers.map((marker) => marker.sequenceNumber)).toEqual([1, 2, 3]);
});

test("Phase 5.10 keeps two-digit marker labels aligned while transportation cards stay unnumbered", () => {
  const destinations = Array.from({ length: 12 }, (_, index) => ({
    id: `visit-${index + 1}`,
    item_type: "visit",
    location_name: `Destination ${index + 1}`,
    latitude: 35 + index / 100,
    longitude: 135 + index / 100,
  }));
  const markers = buildDayMapMarkers([
    ...destinations.slice(0, 6),
    { id: "transport-6-7", item_type: "transport", from_item_id: "visit-6", to_item_id: "visit-7" },
    ...destinations.slice(6),
  ]);

  expect(markers.map((marker) => marker.sequenceNumber)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
  expect(markers).toHaveLength(12);

  const twelfthMarkerSvg = buildDestinationMarkerSvg({ order: markers[11].sequenceNumber });
  expect(twelfthMarkerSvg).toContain('font-size="11.5"');
  expect(twelfthMarkerSvg).toContain(">12</text>");
});

test("Phase 5.10 reorder and type edits update marker semantics without changing identity or coordinates", () => {
  const originalItems = [
    { id: "visit-a", item_type: "visit", type: "attraction", location_name: "A", latitude: 35.01, longitude: 135.01 },
    { id: "visit-b", item_type: "visit", type: "food", location_name: "B", latitude: 35.02, longitude: 135.02 },
    { id: "visit-c", item_type: "visit", type: "hotel", location_name: "C", latitude: 35.03, longitude: 135.03 },
  ];
  const originalMarkers = buildDayMapMarkers(originalItems);
  const updatedMarkers = buildDayMapMarkers([
    originalItems[2],
    { ...originalItems[0], type: "transport", title: "Airport" },
    originalItems[1],
  ]);

  expect(updatedMarkers.map((marker) => marker.itemId)).toEqual(["visit-c", "visit-a", "visit-b"]);
  expect(updatedMarkers.map((marker) => marker.sequenceNumber)).toEqual([1, 2, 3]);
  expect(updatedMarkers.find((marker) => marker.itemId === "visit-a")).toMatchObject({
    id: "map-marker:visit-a",
    category: "transport",
    latitude: 35.01,
    longitude: 135.01,
  });
  expect(originalMarkers.find((marker) => marker.itemId === "visit-a")).toMatchObject({
    id: "map-marker:visit-a",
    category: "attraction",
    latitude: 35.01,
    longitude: 135.01,
  });
});

test("Phase 5.4 hotfix keeps transport-category destinations as markers", () => {
  const markers = buildDayMapMarkers([
    {
      id: "visit-airport",
      item_type: "visit",
      type: "transport",
      title: "Kansai Airport",
      location_name: "Kansai International Airport",
      map_url: "https://maps.example/airport",
      latitude: "34.4347",
      longitude: "135.244",
    },
    {
      id: "transport-airport-hotel",
      item_type: "transport",
      type: "transport",
      title: "Train",
      from_item_id: "visit-airport",
      to_item_id: "visit-hotel",
      map_url: "https://maps.example/train",
      latitude: "34.5",
      longitude: "135.3",
    },
    {
      id: "visit-hotel",
      item_type: "visit",
      type: "hotel",
      title: "Hotel",
      location_name: "Hotel",
      map_url: "https://maps.example/hotel",
      latitude: "34.7",
      longitude: "135.5",
    },
  ]);

  expect(markers.map((marker) => marker.itemId)).toEqual(["visit-airport", "visit-hotel"]);
  expect(markers.map((marker) => marker.sequenceNumber)).toEqual([1, 2]);
  expect(markers[0]).toMatchObject({
    itemId: "visit-airport",
    latitude: 34.4347,
    longitude: 135.244,
    hasCoordinates: true,
  });
});

test("Phase 5.4 keeps marker labels aligned to Timeline destination sequence", () => {
  const markers = buildDayMapMarkers([
    {
      id: "visit-a",
      item_type: "visit",
      location_name: "A",
      map_url: "https://maps.example/a",
      latitude: "35",
      longitude: "135",
    },
    { id: "visit-b", item_type: "visit", location_name: "B", map_url: "", latitude: null, longitude: null },
    { id: "transport-b-c", item_type: "transport", from_item_id: "visit-b", to_item_id: "visit-c" },
    {
      id: "visit-c",
      item_type: "visit",
      location_name: "C",
      map_url: "https://maps.example/c",
      latitude: "36",
      longitude: "136",
    },
  ]);

  expect(markers.map((marker) => marker.itemId)).toEqual(["visit-a", "visit-c"]);
  expect(markers.map((marker) => marker.sequenceNumber)).toEqual([1, 3]);
});

test("Phase 4.9a handles missing and invalid coordinates without throwing", () => {
  expect(() =>
    buildDayMapMarkers([
      { id: "visit-a", item_type: "visit", location_name: "A", map_url: "https://maps.example/a", latitude: "", longitude: null },
      { id: "visit-b", item_type: "visit", location_name: "B", map_url: "https://maps.example/b", latitude: "north", longitude: "135.7" },
    ]),
  ).not.toThrow();

  const markers = buildDayMapMarkers([
    { id: "visit-a", item_type: "visit", location_name: "A", map_url: "https://maps.example/a", latitude: "", longitude: null },
    { id: "visit-b", item_type: "visit", location_name: "B", map_url: "https://maps.example/b", latitude: "north", longitude: "135.7" },
  ]);

  expect(markers).toMatchObject([
    { itemId: "visit-a", latitude: null, longitude: null, hasCoordinates: false, coordinateSource: "missing" },
    { itemId: "visit-b", latitude: null, longitude: null, hasCoordinates: false, coordinateSource: "missing" },
  ]);
});

test("Phase 5.2 rejects out-of-range coordinates for marker input", () => {
  const markers = buildDayMapMarkers([
    { id: "visit-a", item_type: "visit", location_name: "A", map_url: "https://maps.example/a", latitude: "91", longitude: "135.7" },
    { id: "visit-b", item_type: "visit", location_name: "B", map_url: "https://maps.example/b", latitude: "35", longitude: "181" },
  ]);

  expect(markers).toMatchObject([
    { itemId: "visit-a", latitude: null, longitude: null, hasCoordinates: false, coordinateSource: "missing" },
    { itemId: "visit-b", latitude: null, longitude: null, hasCoordinates: false, coordinateSource: "missing" },
  ]);
});

test("Phase 5.2 skips marker output after Map URL and coordinates are cleared", () => {
  const markers = buildDayMapMarkers([
    { id: "visit-a", item_type: "visit", location_name: "A", map_url: "", latitude: null, longitude: null },
    { id: "visit-b", item_type: "visit", location_name: "B", map_url: null, latitude: null, longitude: null },
    { id: "visit-c", item_type: "visit", location_name: "C", map_url: "https://maps.example/c", latitude: null, longitude: null },
  ]);

  expect(markers.map((marker) => marker.itemId)).toEqual(["visit-c"]);
  expect(markers[0]).toMatchObject({ itemId: "visit-c", hasCoordinates: false, coordinateSource: "missing" });
});

test("Phase 4.9a preserves neutral provider fields without binding to Google", () => {
  const markers = buildDayMapMarkers([
    {
      id: "visit-a",
      item_type: "visit",
      title: "Provider-backed place",
      location_name: "Provider Place",
      map_url: "https://maps.example/provider-place",
      map_provider: "maptiler",
      provider_place_id: "provider-place-1",
    },
  ]);

  expect(markers[0]).toMatchObject({
    provider: "maptiler",
    providerPlaceId: "provider-place-1",
  });
});

test("Phase 4.9a does not mutate input items", () => {
  const items = [
    {
      id: "visit-a",
      item_type: "visit",
      title: "A",
      location_name: "A",
      latitude: "35",
      longitude: "135",
    },
  ];
  const snapshot = structuredClone(items);

  buildDayMapMarkers(items);

  expect(items).toEqual(snapshot);
});

test("Phase 5.1a Demo fixture includes mock coordinates for static map markers", () => {
  const demoTrip = readDemoTrip();
  const dayOneMarkers = buildDayMapMarkers(
    demoTrip.itinerary_items.filter((item) => item.day_index === 1),
    { requireLocation: true },
  );

  expect(dayOneMarkers.length).toBeGreaterThan(0);
  expect(dayOneMarkers.some((marker) => marker.hasCoordinates)).toBe(true);
  expect(dayOneMarkers.filter((marker) => marker.hasCoordinates).length).toBeGreaterThanOrEqual(4);
});
