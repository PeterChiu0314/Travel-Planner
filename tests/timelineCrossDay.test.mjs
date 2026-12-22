import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expenseBackend} from "./helpers/expenseBackend.js";
import {applyCrossDayMove, planCrossDayMove} from "../src/lib/timelineCrossDay.js";
import {buildTimelineVisitDisplayOrder, nextUntimedAppendOrder} from "../src/lib/timelineUntimedOrdering.js";

const visit = (id,start_time,end_time,is_fixed=false) => ({id,start_time,end_time,is_fixed,item_type:"visit"});
const transport = (id,from_item_id,to_item_id) => ({id,from_item_id,to_item_id,item_type:"transport",transport_role:"normal_pair",transport_duration_minutes:12});
const sample = () => [
  [visit("A","09:00","10:00"),visit("B","10:00","11:30"),visit("C","11:30","12:30")],
  [visit("D","09:00","10:00"),visit("E","10:00","11:00"),visit("F","11:00","12:00")],
];
function move(itemsByDay,itemId="B",beforeId="E") {
  return planCrossDayMove({itemsByDay,source:0,target:1,itemId,beforeId,userId:"me"});
}
function result(itemsByDay,plan) {
  assert.ok(plan.ok,plan.validationError);
  return Object.fromEntries(applyCrossDayMove(itemsByDay.flat(),plan,"2027-01-02").map(row=>[row.id,row]));
}
test("two suffixes preserve duration, round after transport and stop at fixed anchors",()=>{
  const items=sample();
  const rows=result(items,move(items));
  assert.deepEqual([rows.C.start_time,rows.B.start_time,rows.B.end_time,rows.F.end_time],["10:00","10:00","11:30","13:30"]);
  items[1].push(transport("EF","E","F"));
  const first=result(items,move(items,"A","D"));
  assert.deepEqual([first.B.start_time,first.A.start_time,first.F.start_time,first.EF.to_snapshot_start_time],["09:00","09:00","12:15","12:15"]);
  items[1][2].is_fixed=true;
  assert.deepEqual(move(items).days[1].automaticUntimedItemIds,["B","E"]);
  assert.equal(result(items,move(items)).F.start_time,"11:00");
  assert.equal(move(items,"B",null).requiresConfirmation,false);
  items[0][1].is_fixed=true;
  assert.equal(move(items).ok,false);
  assert.equal(move(items,"EF").ok,false);
});

test("empty and Untimed-only boards, invalid pairs, midnight and both days' effects",()=>{
  const [from,to]=sample();
  assert.equal(result([from,[]],move([from,[]],"B",null)).B.start_time,"10:00");
  const untimed=[visit("U"),visit("V")];
  const mixed=[from,untimed];
  const rows=result(mixed,move(mixed,"B","V"));
  assert.deepEqual(buildTimelineVisitDisplayOrder([rows.U,rows.V,rows.B]).map(row=>row.id),["U","B","V"]);
  to[1].start_time="14:00"; to[1].end_time="15:00"; to.pop();
  const only=[[...untimed,transport("UV","U","V")],to];
  const plan=move(only,"U","E");
  assert.deepEqual(plan.days[0].removedTransportIds,["UV"]);
  assert.equal(result(only,plan).E.start_time,"14:00");
  assert.equal(result(only,plan).U.start_time,undefined);
  from.push(transport("AB","A","B"));
  to.push(transport("DE","D","E"));
  assert.deepEqual(move([from,to]).effects.map(e=>e.removedTransportIds),[["AB"],["DE"]]);
  to[1]=visit("E","22:30","23:00");
  assert.deepEqual(move([from,to],"B",null).days[1].automaticUntimedItemIds,["B"]);
});

test("RPC rechecks versions, locks and impacts, preserves IDs and rolls back both days",async()=>{
  const {sql,trip,A,B}=await expenseBackend({timeline:true});
  try {
    const ids={};
    const query=async (s,params=[]) => (await sql.query(s,params)).rows;
    const actor=id=>query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1",[trip]);
    for (const [day,items] of sample().entries()) for(const row of items){
      ids[row.id]=randomUUID();
      await query("insert into public.itinerary_items(id,trip_id,day_index,title,start_time,end_time,sort_order,type) values ($1,$2,$3,$4,$5,$6,1,'attraction')",
        [ids[row.id],trip,day,row.id,row.start_time,row.end_time]);
    }
    await query("insert into public.itinerary_alternatives(itinerary_item_id,title) values ($1,'backup')",[ids.B]);
    await query("with s as (insert into public.accommodations(trip_id,name) values ($1,'stay') returning id) insert into public.itinerary_stay_links select $2,$1,id from s",[trip,ids.B]);
    await query("insert into public.itinerary_route_overrides(trip_id,day_index,from_item_id,to_item_id) values ($1,1,$2,$3)",[trip,ids.D,ids.E]);
    await query(`with e as (insert into expense_stage_b.expense_items(id,trip_id,title,payment_state,budget,paid)
      values(gen_random_uuid(),$1,'fare','paid','{"amount":100}','{"amount":90}') returning id)
      insert into expense_stage_b.expense_itinerary_links select id,$1,$2 from e`,[trip,ids.B]);
    const read=async()=> {
      const rows=await query("select to_jsonb(i) as item from public.itinerary_items i where trip_id=$1 order by id",[trip]);
      return [0,1,2].map(day=>rows.map(r=>r.item).filter(row=>row.day_index===day));
    };
    const preview=async()=>move(await read(),ids.B,ids.E);
    const submit=(plan,effects=plan.effects)=>query("select public.move_timeline_visit($1,0,1,$2,$3,$4,$5,$6,$7)",
      [trip,ids.B,ids.E,...plan.days.map(d=>d.expectedIds),JSON.stringify(plan.baselines),JSON.stringify(effects)]);
    const old=await preview();
    await actor(randomUUID());
    await sql.exec("set role authenticated");
    await assert.rejects(submit(old),/permission_denied/);
    await actor(A);
    await sql.exec("reset role");
    await query("update public.itinerary_items set locked_by=$1,locked_at=now() where id=$2",[B,ids.E]);
    await assert.rejects(submit(old),/stale_manifest|item_locked/);
    const fresh=await read();
    const locked=move(fresh,ids.B,ids.E);
    assert.equal(locked.validationError,"item_locked");
    await assert.rejects(submit({...old,baselines:Object.fromEntries(fresh.flat().map(row=>[row.id,row.updated_at]))}),/item_locked/);
    await query("update public.itinerary_items set locked_by=null,locked_at=null where id=$1",[ids.E]);
    await query("update public.itinerary_items set locked_by=$1,locked_at=now() where id=$2",[B,ids.A]);
    await query("insert into public.itinerary_items(trip_id,day_index,title,type,sort_order,locked_by,locked_at) values ($1,1,'Late','note',42,$2,now())",[trip,B]);
    const plan=await preview();
    assert.ok(plan.ok);
    const before=await read();
    await assert.rejects(submit(plan,[]),/repreview_required/);
    await sql.exec(`create function public.fail_test() returns trigger language plpgsql as $$begin raise exception 'late failure'; end;$$;
      create trigger fail_test before delete on public.itinerary_route_overrides for each row execute function public.fail_test();`);
    await assert.rejects(submit(plan),/late failure/);
    assert.deepEqual(await read(),before);
    await sql.exec("drop trigger fail_test on public.itinerary_route_overrides; set role authenticated");
    await submit(plan);
    await assert.rejects(submit(plan),/stale_manifest/);
    await sql.exec("reset role");
    const [source,target]=await read();
    assert.equal(source.find(r=>r.title==="C").start_time,"10:00:00");
    assert.equal(target.find(r=>r.title==="Late").sort_order,42);
    assert.equal(target.find(r=>r.id===ids.B).end_time,"11:30:00");
    assert.equal(target.find(r=>r.id===ids.F).end_time,"13:30:00");
    assert.equal((await query("select from public.itinerary_route_overrides where trip_id=$1",[trip])).length,0);
    assert.deepEqual(await query("select e.budget,e.paid from expense_stage_b.expense_items e join expense_stage_b.expense_itinerary_links l on l.expense_id=e.id where l.itinerary_item_id=$1",[ids.B]),[{budget:{amount:100},paid:{amount:90}}]);
    assert.equal((await query("select from public.itinerary_items i join public.trips t on t.id=i.trip_id join public.itinerary_stay_links s on s.itinerary_item_id=i.id join public.itinerary_alternatives a on a.itinerary_item_id=i.id where i.id=$1 and i.date=t.start_date+1",[ids.B])).length,1);
  } finally {await sql.close();}
});

test("server applies combined transport effects, fixed overflow, Untimed and empty-day moves",async()=>{
  const {sql,trip,A}=await expenseBackend({timeline:true});
  try {
    await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1",[trip]);
    const ids={};
    for(const [day,items] of sample().entries()) for (const row of items) {
      ids[row.id]=randomUUID();
      await sql.query("insert into public.itinerary_items(id,trip_id,day_index,title,start_time,end_time,sort_order,type,is_fixed) values ($1,$2,$3,$4,$5,$6,1,'attraction',$7)",
        [ids[row.id],trip,day,row.id,row.start_time,row.end_time,row.id==="F"]);
    }
    for(const [day,from,to] of [[0,"A","B"],[1,"D","E"],[1,"E","F"]]){
      await sql.query(`insert into public.itinerary_items(trip_id,day_index,sort_order,type,title,item_type,from_item_id,to_item_id,transport_role,transport_duration_minutes)
        values ($1,$2,3,'transport','Bus','transport',$3,$4,'normal_pair',12)`,[trip,day,ids[from],ids[to]]);
    }
    await sql.query("select set_config('request.jwt.claim.sub',$1,false)",[A]);
    await sql.exec("set role authenticated");
    const read=async()=> (await sql.query("select to_jsonb(i) as item from public.itinerary_items i where trip_id=$1",[trip])).rows.map(r=>r.item);
    async function transfer(source,target,itemId,beforeId) {
      const rows=await read();
      const itemsByDay=[0,1,2,3].map(day=>rows.filter(row=>row.day_index===day));
      const plan=planCrossDayMove({itemsByDay,source,target,itemId,beforeId,userId:A});
      assert.ok(plan.ok,plan.validationError);
      await sql.query("select public.move_timeline_visit($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [trip,source,target,itemId,beforeId,...plan.days.map(d=>d.expectedIds),JSON.stringify(plan.baselines),JSON.stringify(plan.effects)]);
      return plan;
    }
    const plan=await transfer(0,1,ids.B,ids.E);
    assert.deepEqual(plan.days.map(p=>p.removedTransportIds.length),[1,2]);
    assert.deepEqual(plan.days[1].automaticUntimedItemIds,[ids.B,ids.E]);
    const after=await read();
    assert.equal(after.find(r=>r.id===ids.B).start_time,null);
    assert.equal(after.find(r=>r.id===ids.F).start_time,"11:00:00");
    assert.equal(after.filter(r=>r.item_type==="transport").length,0);
    await transfer(1,2,ids.B,null);
    const subsequent=await transfer(1,2,ids.E,ids.B);
    assert.equal(subsequent.days[0].removedTransportIds.length,0);
    await transfer(0,3,ids.C,null);
    const last=await read();
    assert.deepEqual(buildTimelineVisitDisplayOrder(last.filter(r=>r.day_index===2)).map(r=>r.title),["E","B"]);
    assert.equal(last.find(r=>r.id===ids.C).start_time,"10:00:00");
  } finally {await sql.close();}
});

test("cross-day inserts preserve legacy Untimed ranks and a peer's edit lock in JS and SQL", async () => {
  const {sql, trip, A, B} = await expenseBackend({timeline:true});
  try {
    await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1", [trip]);
    await sql.query(`insert into public.itinerary_items
      (trip_id,day_index,title,type,sort_order,start_time,end_time,locked_by,locked_at) values
      ($1,0,'M','note',1,null,null,null,null),
      ($1,2,'T','note',1,'08:00','09:00',null,null),
      ($1,1,'A','note',1,'09:00','10:00',null,null),
      ($1,1,'U1','note',10,null,null,$2,now()),
      ($1,1,'U2','note',20,null,null,null,null),
      ($1,1,'U3','note',30,null,null,null,null),
      ($1,1,'U4','note',40,null,null,null,null)`, [trip,B]);
    await sql.query("select set_config('request.jwt.claim.sub',$1,false)", [A]);
    await sql.exec("set role authenticated");
    async function read() {
      const {rows} = await sql.query("select to_jsonb(i) as item from public.itinerary_items i where trip_id=$1", [trip]);
      return [0,1,2].map(day => rows.map(row => row.item).filter(item => item.day_index === day));
    }
    const original = (await read())[1];
    const untimed = rows => rows.filter(row => row.title.startsWith("U")).sort((a,b) => a.sort_order-b.sort_order);
    for (const source of [0,2]) {
      const itemsByDay = await read();
      const itemId = itemsByDay[source][0].id;
      const beforeId = source === 0 ? null : original.find(row => row.title === "U1").id;
      const plan = planCrossDayMove({itemsByDay,source,target:1,itemId,beforeId,userId:A});
      assert.ok(plan.ok,plan.validationError);
      const preview = result(itemsByDay,plan);
      await sql.query("select public.move_timeline_visit($1,$2,1,$3,$4,$5,$6,$7,$8)",
        [trip,source,itemId,beforeId,...plan.days.map(day => day.expectedIds),JSON.stringify(plan.baselines),JSON.stringify(plan.effects)]);
      const target = (await read())[1];
      const expected = ["A","U1","U2","U3","U4","M"];
      if (source === 2) expected.splice(1,0,"T");
      for (const rows of [target,target.map(row => preview[row.id])]) {
        assert.deepEqual(buildTimelineVisitDisplayOrder(rows).map(row => row.title),expected);
        assert.deepEqual(untimed(rows),untimed(original));
      }
      for (const row of target) assert.equal(row.sort_order,preview[row.id].sort_order);
    }
  } finally {
    await sql.close();
  }
});

test("a dense insertion shifts only the unlocked neighbor before a locked rank", async () => {
  const {sql, trip, A, B} = await expenseBackend({timeline:true});
  try {
    await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1", [trip]);
    await sql.query(`insert into public.itinerary_items
      (trip_id,day_index,title,type,sort_order,locked_by,locked_at) values
      ($1,0,'M','note',1,null,null),
      ($1,1,'U1','note',10,null,null),
      ($1,1,'U2','note',11,$2,now()),
      ($1,1,'U3','note',12,null,null)`, [trip,B]);
    await sql.query("select set_config('request.jwt.claim.sub',$1,false)", [A]);
    await sql.exec("set role authenticated");
    async function read() {
      const {rows} = await sql.query("select to_jsonb(i) as item from public.itinerary_items i where trip_id=$1 order by title", [trip]);
      return rows.map(row => row.item);
    }
    const [moved,left,locked,right] = await read();
    const itemsByDay = [[moved],[left,locked,right]];
    const plan = move(itemsByDay,moved.id,locked.id);
    const preview = result(itemsByDay,plan);
    await sql.query("select public.move_timeline_visit($1,0,1,$2,$3,$4,$5,$6,$7)",
      [trip,moved.id,locked.id,...plan.days.map(day => day.expectedIds),JSON.stringify(plan.baselines),JSON.stringify(plan.effects)]);
    const after = await read();
    assert.deepEqual(after.slice(2),[locked,right]);
    assert.deepEqual(buildTimelineVisitDisplayOrder(after).map(row => row.title),["U1","M","U2","U3"]);
    for (const row of after) assert.equal(row.sort_order,preview[row.id].sort_order);
  } finally {
    await sql.close();
  }
});

test("cross-day rebases a saved-place slot without invalidating the peer's editor version", async () => {
  const {sql, trip, A, B} = await expenseBackend({timeline:true});
  try {
    await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1", [trip]);
    const encoded = nextUntimedAppendOrder([visit("A","09:00","10:00")]);
    await sql.query(`insert into public.itinerary_items
      (trip_id,day_index,title,type,sort_order,start_time,end_time,locked_by,locked_at) values
      ($1,0,'M','note',1,'08:00','09:00',null,null),
      ($1,1,'A','note',1,'09:00','10:00',null,null),
      ($1,1,'U','note',$3,null,null,$2,now())`, [trip,B,encoded]);
    await sql.query("select set_config('request.jwt.claim.sub',$1,false)", [A]);
    await sql.exec("set role authenticated");
    const read = async () => (await sql.query("select to_jsonb(i) as item from public.itinerary_items i where trip_id=$1 order by title", [trip]))
      .rows.map(row => row.item);
    const [first,moved,locked] = await read();
    assert.equal(locked.sort_order, -1998498976);
    const itemsByDay = [[moved],[first,locked]];
    const plan = planCrossDayMove({itemsByDay,source:0,target:1,itemId:moved.id,beforeId:locked.id,userId:A});
    const preview = result(itemsByDay,plan);
    assert.equal(plan.days[1].affectedItemIds.includes(locked.id), false);
    assert.equal(preview[locked.id].sort_order, encoded + 1000000);
    const args = [trip,moved.id,locked.id,...plan.days.map(day => day.expectedIds),JSON.stringify(plan.baselines),JSON.stringify(plan.effects)];
    await sql.query("select public.move_timeline_visit($1,0,1,$2,$3,$4,$5,$6,$7)", args);
    const rows = await read();
    assert.deepEqual(buildTimelineVisitDisplayOrder(rows).map(row => row.title), ["A","M","U"]);
    assert.deepEqual(rows.find(row => row.id === locked.id), {...locked,sort_order:preview[locked.id].sort_order});
    assert.deepEqual(rows.find(row => row.id === moved.id).start_time, "10:00:00");
    await assert.rejects(sql.query("select public.move_timeline_visit($1,0,1,$2,$3,$4,$5,$6,$7)", args), /stale_manifest/);

    await sql.query("select set_config('request.jwt.claim.sub',$1,false)", [B]);
    const {rows:[saved]} = await sql.query(
      "update public.itinerary_items set note='Finished peer edit' where id=$1 and updated_at=$2 returning sort_order,updated_at,note",
      [locked.id,locked.updated_at],
    );
    assert.equal(saved.note,"Finished peer edit");
    assert.equal(saved.sort_order,preview[locked.id].sort_order);
    assert.notEqual(new Date(saved.updated_at).getTime(),new Date(locked.updated_at).getTime());
  } finally {
    await sql.close();
  }
});
