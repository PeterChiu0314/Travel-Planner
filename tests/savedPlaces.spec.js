import {test,expect} from "@playwright/test";
import {backend,boot} from "./helpers/formalBudgetMock.js";

for (const manualRetry of [false, true]) {
  test(`Formal saved places recovers after ${manualRetry ? "manual" : "automatic"} retry and ignores stale reads`, async ({page}) => {
    const db = backend();
    const readBoard = (displayName, revision) => ({
      data: {
        trip_id: "trip", categories: ["attraction"], revision,
        places: [{ key: "place", displayName, type: "attraction", latitude: 35, longitude: 135.75 }],
      },
      error: null,
    });
    let attempts = 0;
    const successfulAttempt = manualRetry ? 3 : 2;
    let releaseStalledRead;
    const stalledRead = new Promise(resolve => { releaseStalledRead = resolve; });
    const request = db.request.bind(db);
    db.request = payload => {
      if (payload.op !== "read" || payload.table !== "trip_saved_places") return request(payload);
      attempts++;
      return attempts >= successfulAttempt ? readBoard("重試載入的景點", 1) : stalledRead;
    };

    await page.clock.install();
    await boot(page, db, "A", {waitForBudget: false});
    const panel = page.getByRole("complementary", {name: "景點收藏"});
    try {
      await page.getByRole("button", {name: "行程路線", exact: true}).click();
      await page.getByRole("button", {name: "景點收藏", exact: true}).click();
      await expect(panel.getByText("讀取中…", {exact: true})).toBeVisible();
      await expect.poll(() => attempts).toBe(1);
      await page.clock.fastForward(11_000);
      await expect.poll(() => attempts).toBe(2);

      const retryButton = panel.getByRole("button", {name: "重新讀取"});
      if (manualRetry) {
        const retryStatus = panel.getByRole("status").filter({hasText: "讀取逾時，正在重新讀取…"});
        await expect(retryStatus).toBeVisible();
        await expect(retryButton).toHaveCount(0);
        await page.clock.fastForward(11_000);
        await expect(panel.getByRole("alert")).toHaveText("景點收藏讀取逾時");
        await expect(retryStatus).toHaveCount(0);
        expect(attempts).toBe(2);
        await retryButton.click();
      }
      await expect(panel.getByText("重試載入的景點", {exact: true})).toBeVisible();
      await expect(panel.getByRole("alert")).toHaveCount(0);
      await expect(retryButton).toHaveCount(0);

      releaseStalledRead(readBoard("過期回應的景點", 2));
      await expect.poll(() => page.evaluate(() => window.budgetMock.inFlight)).toBe(0);
      await expect(panel.getByText("重試載入的景點", {exact: true})).toBeVisible();
    } finally {
      releaseStalledRead(readBoard("過期回應的景點", 2));
    }
  });
}

test("Formal manual selection opens preview before saving, then day switch preserves edits",async({page})=>{
 const db=backend();
 const request=db.request.bind(db);
 db.request=async payload=>{
   if(payload.name!=="change_saved_places") return request(payload);
   const {p_places:places,p_categories:categories,p_revision}=payload.args;
   const data={trip_id:"trip",places,categories,revision:p_revision+1};
   db.rows.trip_saved_places=[data];
   return {data,error:null};
 };
 await page.route("**/src/components/map/MapPanel.jsx*",async route=>{
   const response=await route.fetch();
   const body=(await response.text()).replace(/const envProviderId = [^;]+;/,'const envProviderId = "google";')
     .replace(/const apiKey = [^;]+;/,'const apiKey = "mock";');
   await route.fulfill({response,body});
 });
 await page.route("**/src/app/TripWorkspace.jsx*",async route=>{
   const response=await route.fetch();
   const body=(await response.text()).replace(/canAddLocationOnMap: getMapProviderConfig\([\s\S]*?\)\.canLoadRealMap,/, "canAddLocationOnMap: true,");
   await route.fulfill({response,body});
 });
 await page.addInitScript(()=>{
   class Map {
     constructor(canvas) {
       const mapLayer = document.createElement("div");
       mapLayer.className = "mock-google-map-layer";
       mapLayer.style.cursor = "grab";
       canvas.append(mapLayer);
     }
     addListener(type,fn){if(type==="click") window.mapClick=fn;return {remove(){}};}
     setCenter(){} setZoom(){} panTo(){} fitBounds(){}
   }
   class Marker {addListener(){} setMap(){} setIcon(){} setZIndex(){}}
   class LatLngBounds {extend(){}}
   window.google={maps:{Map,Marker,LatLngBounds,importLibrary:async()=>({Map,LatLngBounds})}};
 });
 await boot(page,db,"A",{waitForBudget:false});
 await page.getByRole("button",{name:"行程路線",exact:true}).click();
 const mapLayer = page.locator(".mock-google-map-layer");
 const cancelAdd = page.locator(".map-area-tools").getByRole("button",{name:"取消新增地點",exact:true});
 await expect(mapLayer).toHaveCSS("cursor","grab");
 await page.getByRole("button",{name:"新增行程",exact:true}).click();
 await expect(mapLayer).toHaveCSS("cursor","crosshair");
 await cancelAdd.click();
 await expect(mapLayer).toHaveCSS("cursor","grab");
 await expect(page.locator(".map-add-itinerary-button")).toHaveCSS("opacity","0");
 await page.getByRole("separator",{name:"調整地圖旁行程欄寬"}).press("Enter");
 const fullMapAdd = page.locator(".map-route-edit-button + .map-add-itinerary-button");
 await expect(fullMapAdd).not.toHaveAttribute("aria-hidden","true");
 await fullMapAdd.click();
 await expect(page.locator(".itinerary-panel")).toBeHidden();
 await expect(cancelAdd).toBeVisible();
 await expect(page.locator(".map-area-point-button")).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>typeof window.mapClick)).toBe("function");
 await page.evaluate(()=>window.mapClick({latLng:{lat:()=>35,lng:()=>135}}));
 const dialog=page.locator(".saved-preview");
 await dialog.getByLabel("地點名稱").fill("新景點");
 await dialog.getByRole("combobox",{name:"分類"}).click();
 await page.getByRole("option",{name:"餐飲",exact:true}).click();
 await dialog.getByRole("button",{name:"收藏",exact:true}).click();
 expect(db.rows.trip_saved_places[0].places[0].type).toBe("food");
 await expect(dialog).toHaveCount(0);
 await page.locator(".saved-toggle").click();
 await page.locator(".saved-name").click();
 await dialog.getByLabel("編輯收藏").click();
 await dialog.getByLabel("備註",{exact:true}).fill("保留草稿");
 await page.getByRole("separator",{name:"展開行程面板"}).press("Enter");
 await page.locator('.day-tab[data-day-index="1"]').click();
 await expect(dialog.getByLabel("備註",{exact:true})).toHaveValue("保留草稿");
 await dialog.getByText("取消").click();
 await expect(dialog).toContainText("加入 Day 2");
});

test("Formal library scrolls separately and folds long categories without drag handles", async ({page}) => {
  const db = backend();
  db.rows.trip_saved_places = [{
    trip_id:"trip", categories:["attraction","food","hotel","transport","note"], revision:1,
    places:Array.from({length:80}, (_,i)=>({
      key:"place-"+i, displayName:"京都景點 "+i, type:"attraction",
      latitude:35 + i/1000, longitude:135.75, note:"", id:"", mapUrl:"",
    })),
  }];
  await boot(page,db,"A",{waitForBudget:false});
  await page.getByRole("button",{name:"行程路線",exact:true}).click();
  await page.getByLabel("隱藏地圖",{exact:true}).click();
  await page.locator(".saved-toggle").click();
  await expect(page.locator(".sidebar")).toHaveClass(/collapsed/);
  const rows = page.locator(".saved-name");
  await expect(rows).toHaveCount(80);
  await expect(rows.last()).not.toBeInViewport();
  await rows.last().scrollIntoViewIfNeeded();
  await expect(page.locator(".saved-board header")).toBeInViewport();
  await expect(page.locator(".saved-row.group .saved-grip")).toHaveCount(0);
  const group = page.locator(".saved-row.group button");
  await group.click();
  await expect(rows).toHaveCount(0);
  await group.click();
  await expect(rows).toHaveCount(80);
  await page.getByLabel("關閉景點收藏").click();
  await expect(page.locator(".sidebar")).not.toHaveClass(/collapsed/);
});

test("saved preview survives day changes and transfers once",async({page})=>{
 await page.goto("/demo/timeline");
 await page.getByRole("button",{name:"景點收藏",exact:true}).click();
 await page.locator(".saved-name").first().click();
 const preview=page.locator(".saved-preview");
 await preview.getByLabel("編輯收藏").click();
 await preview.getByLabel("地點名稱").fill("測試庭園");
 await page.locator('.day-tabs [data-day-index="1"]').first().click();
 await preview.getByText("儲存").click();
 await expect(preview).toContainText("測試庭園");
 await page.setViewportSize({width:1100,height:740});
 const panel=await page.locator(".saved-board").boundingBox();
 const box=await preview.boundingBox();
 expect(box.x+box.width).toBeLessThanOrEqual(panel.x);
 await preview.getByText("加入 Day 2").click();
 await expect(page.locator(".saved-name")).toHaveCount(2);
 await expect(page.locator(".itinerary-panel")).toContainText("測試庭園");
});
test("saved markers are independent and a collapsed group accepts drops",async({page})=>{
 await page.goto("/demo/timeline");
 await page.locator(".saved-toggle").click();
 await page.locator(".saved-pin").first().click();
 await expect(page.locator(".saved-row.selected")).toHaveCount(1);
 await page.getByLabel("地圖圖層").click();
 await page.getByText("收藏點位",{exact:true}).click();
 await expect(page.locator(".saved-preview")).toHaveCount(0);
 await expect(page.locator(".saved-pin")).toHaveCount(0);
 const group=page.locator(".saved-row.group").filter({hasText:"景點"});
 await expect(group.locator("button")).toHaveCount(1);
 await group.locator("button").click();
 const from=await page.locator(".saved-grip[aria-label='拖曳錦市場']").boundingBox();
 const to=await group.boundingBox();
 await page.mouse.move(from.x+8,from.y+8);
 await page.mouse.down();
 await page.mouse.move(from.x+15,from.y+8);
 await page.mouse.move(to.x+45,to.y+15);
 await expect(group.locator("+ .saved-insertion")).toContainText("錦市場");
 await page.mouse.up();
 await expect(group).toContainText("3");
 // dnd-kit suppresses the release click for 50 ms after a pointer drag.
 await group.locator("button:last-child").click({delay:80});
 await page.getByLabel("刪除錦市場").click();
 await expect(page.locator(".saved-name")).toHaveCount(2);
});

test("Demo landmarks support both collecting and opening the regular editor", async ({page}) => {
  await page.goto("/demo/timeline");
  await page.locator(".saved-toggle").click();
  await page.getByRole("button", {name:"京都御苑", exact:true}).click();
  await page.getByRole("button", {name:"收藏", exact:true}).click();
  await expect(page.locator(".saved-name")).toHaveCount(4);
  await page.getByRole("button", {name:"清水寺", exact:true}).click();
  await page.getByRole("button", {name:"編輯地點", exact:true}).click();
  await page.locator(".saved-preview textarea").fill("日落");
  const category = page.getByRole("combobox", {name:"分類", exact:true});
  await category.press("Enter");
  await expect(page.getByRole("option", {name:"景點", exact:true})).toHaveAttribute("aria-selected","true");
  await category.press("ArrowDown");
  await category.press("Enter");
  await expect(category).toContainText("餐飲");
  await page.locator(".saved-preview .places-preview-add-button").click();
  await expect(page.locator('input[value="清水寺"]').first()).toBeVisible();
  await expect(page.locator("textarea").filter({hasText:"日落"}).first()).toBeVisible();
});

test("Demo map toolbar searches local places and supports point picking", async ({page}) => {
  await page.goto("/demo/timeline");
  const search = page.getByRole("search");
  const query = search.getByRole("textbox");
  await expect(search.getByRole("button", {name:"地圖圖層"})).toBeVisible();
  await expect(search.getByRole("button", {name:"編輯地圖路線"})).toBeDisabled();
  await query.fill("清水");
  await search.getByRole("button", {name:"清水寺", exact:true}).click();
  const preview = page.getByRole("dialog", {name:"確認地點"});
  await expect(preview.getByRole("heading", {name:"清水寺", exact:true})).toBeVisible();
  await expect(preview.getByLabel("地點名稱")).toHaveCount(0);
  await search.getByRole("button", {name:"清除搜尋"}).click();
  await query.fill("https://www.google.com/maps?q=35.02,135.76");
  await query.press("Enter");
  await expect(preview.getByRole("link", {name:"Google Maps"})).toHaveAttribute("href", /35\.02,135\.76/);
  await search.getByRole("button", {name:"清除搜尋"}).click();
  await expect(search.locator(".map-area-point-button")).toHaveCount(0);
  await page.getByRole("button", {name:"新增行程",exact:true}).click();
  await page.locator(".kyoto-area").click({position:{x:80,y:180}});
  await expect(preview.getByLabel("地點名稱")).toHaveValue("地圖選點");
});

test("compact left library sorts vertically without moving days", async ({page}) => {
  await page.setViewportSize({width: 1024, height: 740});
  await page.goto("/demo/timeline");
  await page.getByLabel("隱藏地圖", {exact:true}).click();
  await page.locator(".saved-toggle").click();
  const board = page.locator(".itinerary-panel");
  const library = page.locator(".route-collapsed .saved-board");
  const first = library.getByText("二條城", {exact:true});
  const second = library.getByText("平安神宮", {exact:true});
  await expect(first).toBeInViewport();
  await expect(page.locator(".sidebar")).toHaveClass(/collapsed/);
  await expect(library.getByRole("searchbox")).toHaveCount(0);
  await expect(library.locator(".group .saved-grip")).toHaveCount(0);
  await expect(page.locator(".sidebar .brand-copy")).toBeHidden();
  const before = await board.boundingBox();
  const source = await first.boundingBox();
  const sourceRow = await library.locator(".saved-row").filter({hasText:"二條城"}).boundingBox();
  const target = await second.boundingBox();
  expect(source.y).toBeLessThan(target.y);
  const bounds = await library.boundingBox();
  expect(bounds.width).toBeCloseTo(208, 0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(before.x + 1);
  await page.mouse.move(source.x + 5, source.y + 8);
  await page.mouse.down();
  await page.mouse.move(source.x + 12, source.y + 8);
  await page.mouse.move(target.x + 8, target.y + target.height - 1);
  await expect(library.locator(".saved-row:has-text('平安神宮') + .saved-insertion")).toContainText("二條城");
  await expect(page.locator(".saved-drag-preview")).toContainText("二條城");
  expect((await library.locator(".saved-insertion").boundingBox()).height).toBeCloseTo(sourceRow.height, 0);
  expect((await board.boundingBox()).y).toBeCloseTo(before.y, 0);
  await page.mouse.up();
  await expect(library.locator(".saved-name")).toHaveText(["平安神宮", "二條城", "錦市場"]);
});

test("multi-day library changes the shared sidebar once per open or close", async ({page}) => {
  await page.goto("/demo/timeline");
  const sidebar = page.locator(".sidebar");
  const library = page.locator(".saved-board");
  const toggle = page.getByRole("button", {name:"景點收藏", exact:true});
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await toggle.click();
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await page.getByLabel("隱藏地圖",{exact:true}).click();
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await expect(library).toBeVisible();
  await toggle.click();
  await expect(library).toBeHidden();
  await expect(sidebar).not.toHaveClass(/collapsed/);

  await toggle.click();
  await expect(sidebar).toHaveClass(/collapsed/);
  await expect(library).toBeVisible();
  await page.getByLabel("展開 Demo 側欄",{exact:true}).click();
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await expect(library).toBeVisible();
  await toggle.click();
  await expect(library).toBeHidden();
  await expect(sidebar).not.toHaveClass(/collapsed/);

  await toggle.click();
  await expect(sidebar).toHaveClass(/collapsed/);
  await page.getByLabel("顯示地圖",{exact:true}).click();
  await expect(sidebar).toHaveClass(/collapsed/);
  await expect(library).toBeVisible();
  await page.getByLabel("隱藏地圖",{exact:true}).click();
  await expect(sidebar).toHaveClass(/collapsed/);
  await page.getByLabel("展開 Demo 側欄",{exact:true}).click();
  await expect(sidebar).not.toHaveClass(/collapsed/);
  await page.getByLabel("收合側欄",{exact:true}).click();
  await expect(sidebar).toHaveClass(/collapsed/);
  await expect(library).toBeVisible();
  await page.getByLabel("關閉景點收藏").click();
  await expect(library).toBeHidden();
  await expect(sidebar).not.toHaveClass(/collapsed/);
});

test("collapsed board drops onto another day",async({page})=>{
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.goto("/demo/timeline");
 await page.locator(".saved-toggle").click();
 await page.getByLabel("隱藏地圖",{exact:true}).click();
 const day=page.locator('.itinerary-panel [data-day-index="1"]');
 await expect(page.locator(".sidebar")).not.toHaveClass(/collapsed/);
 await day.scrollIntoViewIfNeeded();
 const from=await page.locator(".saved-row:not(.group) .saved-grip").first().boundingBox();
 const to=await day.boundingBox();
 await page.mouse.move(from.x+8,from.y+8);
 await page.mouse.down();
 await page.mouse.move(to.x+60,to.y+56,{steps:20});
 const hint = day.locator(".saved-drop-hint");
 await expect(hint.getByText("放到 Day 2 · 未排時間",{exact:true})).toBeVisible();
 await expect(hint).toContainText("二條城");
 await expect(hint).toBeInViewport({ratio: 0.8});
 await page.keyboard.press("Escape");
 await page.mouse.up();
 await expect(hint).toHaveCount(0);
 await expect(page.locator(".saved-name")).toHaveCount(3);

 const retrySource = await page.locator(".saved-row:not(.group) .saved-grip").first().boundingBox();
 const retryTarget = await day.boundingBox();
 await page.mouse.move(retrySource.x+8,retrySource.y+8);
 await page.mouse.down();
 await page.mouse.move(retryTarget.x+60,retryTarget.y+56,{steps:20});
 await expect(hint).toBeVisible();
 await page.mouse.up();
 await expect(hint).toHaveCount(0);
 await expect(page.locator(".saved-name")).toHaveCount(2);
 await expect(day).toContainText("二條城");
});
