import {test,expect} from "@playwright/test";
import {backend,boot} from "./helpers/formalBudgetMock.js";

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
 await page.addInitScript(()=>{
   class Map {
     addListener(type,fn){if(type==="click") window.mapClick=fn;return {remove(){}};}
     setCenter(){} setZoom(){} panTo(){} fitBounds(){}
   }
   class Marker {addListener(){} setMap(){} setIcon(){} setZIndex(){}}
   class LatLngBounds {extend(){}}
   window.google={maps:{Map,Marker,LatLngBounds,importLibrary:async()=>({Map,LatLngBounds})}};
 });
 await boot(page,db,"A",{waitForBudget:false});
 await page.getByRole("button",{name:"行程路線",exact:true}).click();
 await page.locator(".map-area-point-button").click();
 await page.evaluate(()=>window.mapClick({latLng:{lat:()=>35,lng:()=>135}}));
 const dialog=page.locator(".saved-preview");
 await dialog.getByLabel("地點名稱").fill("新景點");
 await dialog.getByText("加入收藏").click();
 await expect(dialog).toHaveCount(0);
 await page.getByLabel("取消選點",{exact:true}).first().click();
 await page.locator(".saved-toggle").click();
 await page.locator(".saved-name").click();
 await dialog.getByLabel("編輯收藏").click();
 await dialog.getByLabel("備註",{exact:true}).fill("保留草稿");
 await page.locator('.day-tab[data-day-index="1"]').click();
 await expect(dialog.getByLabel("備註",{exact:true})).toHaveValue("保留草稿");
 await dialog.getByText("取消").click();
 await expect(dialog).toContainText("加入 Day 2");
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
 await group.locator("button:last-child").click();
 const from=await page.locator(".saved-grip[aria-label='拖曳錦市場']").boundingBox();
 const to=await group.boundingBox();
 await page.mouse.move(from.x+8,from.y+8);
 await page.mouse.down();
 await page.mouse.move(to.x+45,to.y+15,{steps:15});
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
  await page.getByRole("button", {name:"加入收藏", exact:true}).click();
  await expect(page.locator(".saved-name")).toHaveCount(4);
  await page.getByRole("button", {name:"清水寺", exact:true}).click();
  await page.locator(".saved-preview textarea").fill("日落");
  await page.locator(".saved-preview select").selectOption("food");
  await page.locator(".saved-preview .places-preview-add-button").click();
  await expect(page.locator('input[value="清水寺"]').first()).toBeVisible();
  await expect(page.locator("textarea").filter({hasText:"日落"}).first()).toBeVisible();
});

test("collapsed board drops onto another day",async({page})=>{
 await page.goto("/demo/timeline");
 await page.locator(".saved-toggle").click();
 await page.getByLabel("隱藏地圖",{exact:true}).click();
 const day=page.locator('.itinerary-panel [data-day-index="1"]');
 await expect(day).toBeVisible();
 const from=await page.locator(".saved-row:not(.group) .saved-grip").first().boundingBox();
 const to=await day.boundingBox();
 await page.mouse.move(from.x+8,from.y+8);
 await page.mouse.down();
 await page.mouse.move(to.x+60,to.y+56,{steps:20});
 await page.mouse.up();
 await expect(page.locator(".saved-name")).toHaveCount(2);
 await expect(day).toContainText("二條城");
});
