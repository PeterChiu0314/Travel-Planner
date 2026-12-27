import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {expenseBackend,boot} from "./helpers/expenseBackend.js";
import {backend} from "./helpers/formalBudgetMock.js";

function boards(page) {
  const day = n => page.locator(`.itinerary-panel [data-day-index="${n}"]`);
  const rows = n => day(n).locator("[data-preview-visit-id],[data-sortable-visit-id]");
  async function drag(from,index,to,before,whileDragging) {
    // Drag coordinates must come from the settled board, after the cards arrive.
    await expect(page.locator("html")).not.toHaveAttribute("data-map-slide", /in|out/);
    const sourceRow = rows(from).nth(index);
    const sourceBox = await sourceRow.boundingBox();
    const a = await sourceRow.locator("[data-drag-handle]").first().boundingBox();
    const b = await (before == null ? day(to).locator(".timeline-empty") : rows(to).nth(before)).boundingBox();
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
    await page.mouse.down();
    await page.mouse.move(a.x+a.width/2,b.y+14,{steps:8});
    await page.mouse.move(b.x+70,b.y+14,{steps:18});
    const gap = day(to).locator(".timeline-cross-insertion");
    await expect(gap).toBeVisible();
    await expect(page.locator(".timeline-drag-overlay-card")).toHaveCount(1);
    expect(Math.abs((await gap.boundingBox()).height - sourceBox.height)).toBeLessThan(2);
    if (before != null) {
      expect((await rows(to).nth(before).boundingBox()).y - b.y).toBeGreaterThanOrEqual(sourceBox.height - 2);
    }
    await whileDragging?.();
    await page.mouse.up();
  }
  return {day,rows,drag};
}

test("a peer edit uses the existing hover nameplate without shifting the card", async ({page}) => {
  const db = backend();
  const item = {
    id: "hover-lock-visit", trip_id: db.trips[0].id, day_index: 0, sort_order: 1,
    item_type: "visit", type: "attraction", title: "Hover lock visit",
    start_time: "09:00:00", end_time: "10:00:00",
  };
  db.rows.itinerary_items = [item];
  await boot(page, db, "A", {waitForBudget:false});
  await page.getByRole("button", {name:"行程路線", exact:true}).click();
  const card = page.locator('[data-timeline-item-id="hover-lock-visit"]');
  await expect(card).toBeVisible();
  const originalHeight = (await card.boundingBox()).height;
  const deleteButton = card.getByRole("button", {name:"刪除", exact:true});
  await expect(deleteButton).toBeEnabled();

  Object.assign(item, {locked_by:"B", locked_at:new Date().toISOString()});
  await db.emit("itinerary_items");
  await expect(card).toHaveAttribute("data-remote-selection-label", / · 編輯中$/);
  await expect(card.getByRole("button", {name:"編輯", exact:true})).toBeDisabled();
  await expect(deleteButton).toBeDisabled();
  await expect(card.locator(".lock-note")).toHaveCount(0);
  expect((await card.boundingBox()).height).toBe(originalHeight);
  const nameplateOpacity = () => card.evaluate(el => getComputedStyle(el, "::after").opacity);
  await expect.poll(nameplateOpacity).toBe("0");
  await card.hover();
  await expect.poll(nameplateOpacity).toBe("1");

  Object.assign(item, {locked_by:null, locked_at:null});
  await db.emit("itinerary_items");
  await expect(deleteButton).toBeEnabled();
});

test("collapsed boards allow preview sources, preserve active day and combine both effects",async({page})=>{
  await page.setViewportSize({width:1600,height:920});
  await page.goto("/demo/timeline");
  await page.getByRole("button",{name:"隱藏地圖",exact:true}).click();
  const {day,rows,drag}=boards(page);
  await expect(rows(1)).toHaveCount(7);
  await expect(rows(1).nth(2).locator("[data-drag-handle]")).toHaveCount(0);
  await drag(0,1,2,2);
  const dialog=page.getByRole("dialog");
  await expect(dialog).toContainText("Day 1　移除 1 張交通卡");
  await expect(dialog).toContainText("Day 3　移除 1 張交通卡");
  await dialog.getByText("取消").click();
  await expect(rows(0)).toHaveCount(6);
  await expect(rows(2)).toHaveCount(7);
  await drag(1,0,2,1);
  const moved = rows(2).nth(1);
  await expect(moved.locator(".destination-sequence-badge")).toHaveText("02");
  await expect(moved.locator(".time-block span")).toHaveText(["11:00", "", "13:00"]);
  await expect(moved).toContainText("伏見稻荷大社");
  await expect(rows(1).first().locator(".time-block span")).toHaveText(["07:00", "", "09:00"]);
  await expect(rows(1).first()).toContainText("伏見十石舟");
  await expect(day(0)).toHaveClass(/active/);
  await drag(1,0,0,1);
  await expect(rows(0).nth(1)).toContainText("伏見十石舟");
  await expect(day(0)).toHaveClass(/active/);
});

test("edge scroll reaches far day, Escape keeps visit, confirming applies both sides",async({page})=>{
  await page.setViewportSize({width:1500,height:930});
  await page.goto("/demo/timeline");
  await page.getByRole("button",{name:"隱藏地圖",exact:true}).click();
  const {day,rows,drag}=boards(page);
  const handle=rows(1).first().locator("[data-drag-handle]");
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(1478,260,{steps:16});
  await expect(day(5).locator(".timeline-cross-insertion")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".timeline-cross-insertion")).toHaveCount(0);
  await expect(rows(1)).toHaveCount(7);
  await page.locator(".itinerary-panel").evaluate(node=>node.scrollLeft=0);
  await expect(day(0)).toBeInViewport();
  await drag(0,1,2,2);
  await page.getByRole("button",{name:"確認移動"}).click();
  await expect(rows(0)).toHaveCount(5);
  await expect(rows(2).nth(2)).toContainText("桃園機場");
});

test("Formal preview to empty day deletes the broken pair once and refreshes both sessions",async({page,browser})=>{
  test.skip(!process.env.PGLITE_MODULE);
  const peer = await browser.newPage({viewport:{width:1600,height:920}});
  const {db,sql,trip,A,B,syncItinerary}=await expenseBackend({timeline:true});
  try {
    const id=randomUUID();
    await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1",[trip]);
    const [dates]=(await sql.query("select start_date::text,end_date::text from public.trips where id=$1",[trip])).rows;
    Object.assign(db.trips[0],dates);
    await sql.query("insert into public.itinerary_items(id,trip_id,day_index,title,start_time,end_time,sort_order,type) values($1,$2,1,'Morning','09:00','10:30',1,'attraction')",[id,trip]);
    const destination = randomUUID();
    const bus = randomUUID();
    await sql.query("insert into public.itinerary_items(id,trip_id,day_index,title,start_time,end_time,sort_order,type) values($1,$2,1,'Next','11:00','12:00',2,'attraction')",[destination,trip]);
    await sql.query(`insert into public.itinerary_items(id,trip_id,day_index,sort_order,type,title,item_type,from_item_id,to_item_id,transport_role,transport_duration_minutes)
      values($1,$2,1,3,'transport','Bus','transport',$3,$4,'normal_pair',15)`,[bus,trip,id,destination]);
    await syncItinerary();
    await boot(peer,db,B,{waitForBudget:false});
    await peer.getByRole("button",{name:"行程路線",exact:true}).click();
    await peer.getByRole("button",{name:"隱藏地圖",exact:true}).click();
    const peerBoards = boards(peer);
    await expect(peerBoards.day(1).locator(".transport-preview-card")).toHaveCount(1);
    await boot(page,db,A,{waitForBudget:false});
    await page.getByRole("button",{name:"行程路線",exact:true}).click();
    await page.getByRole("button",{name:"隱藏地圖",exact:true}).click();
    const {day,rows,drag}=boards(page);
    await expect(rows(1)).toHaveCount(2);
    const presence = () => page.evaluate(() => window.budgetMock.lastTripPresence);
    await drag(1,0,2,null, async () => {
      await expect.poll(presence).toMatchObject({dayIndex:0,sourceDrag:{dayIndex:1,itemId:id}});
    });
    await expect.poll(presence).toMatchObject({dayIndex:0,sourceDrag:null});
    await expect(page.getByRole("dialog")).toContainText("移除 1 張交通卡");
    expect(db.expenseCalls.filter(call=>call.name==="move_timeline_visit")).toHaveLength(0);
    await page.getByRole("button",{name:"確認移動"}).click();
    await expect(day(2)).toContainText("Morning");
    await expect(day(1).locator(".transport-preview-card")).toHaveCount(0);
    expect(db.rows.itinerary_items.some(item=>item.id===bus)).toBe(false);
    await db.emit("itinerary_items",{eventType:"DELETE",old:{id:bus,trip_id:trip}});
    await db.emit("itinerary_items",{eventType:"UPDATE",new:{id,trip_id:trip,day_index:2}});
    await expect(peerBoards.day(2)).toContainText("Morning");
    await expect(peerBoards.day(1).locator(".transport-preview-card")).toHaveCount(0);
    expect(peer.qaErrors).toEqual([]);
    await expect(day(0)).toHaveClass(/active/);
    expect(db.expenseCalls.filter(call=>call.name==="move_timeline_visit")).toHaveLength(1);
    expect(db.rows.itinerary_items.find(row=>row.id===id)).toMatchObject({day_index:2,start_time:"09:00:00",end_time:"10:30:00"});
    expect(page.qaErrors).toEqual([]);
  } finally {await peer.close();await sql.close();}
});
