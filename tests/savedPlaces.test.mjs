import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expenseBackend} from "./helpers/expenseBackend.js";
import {buildTimelineVisitDisplayOrder, nextUntimedAppendOrder} from "../src/lib/timelineUntimedOrdering.js";

test("shared board revision fences competing transfers and rolls back invalid days",async()=>{
 const {sql,trip,A,B}=await expenseBackend({timeline:true});
 try{
  await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1",[trip]);
  const actor=id=>sql.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  await actor(A);
  await sql.exec("set role authenticated");
  const p={key:randomUUID(),displayName:"庭園",note:"散步",type:"attraction",latitude:35,longitude:135,mapUrl:"https://www.google.com/maps?q=35,135",id:"abc"};
  const write=(revision,places,day=null)=>sql.query("select * from public.change_saved_places($1,$2,$3,$4,$5,$6)",[
    trip,revision,["attraction","food","hotel","transport","note"],JSON.stringify(places),day===null?null:p.key,day]);
  await write(0,[p]);
  await assert.rejects(write(1,[p,{...p,key:randomUUID(),id:""}]),/Duplicate/);
  await assert.rejects(write(1,[p,{...p,key:randomUUID(),latitude:33}]),/Duplicate/);
  await assert.rejects(write(1,[],8),/Invalid day/);
  await actor(randomUUID());
  await assert.rejects(write(1,[],1),/Forbidden/);
  await actor(B);
  assert.deepEqual((await write(1,[],1)).rows[0].places,[]);
  await actor(A);
  await assert.rejects(write(1,[],2),/List changed/);
  assert.deepEqual((await sql.query("select title,description,start_time,end_time,day_index from public.itinerary_items where trip_id=$1",[trip])).rows,
    [{title:"庭園",description:"散步",start_time:null,end_time:null,day_index:1}]);
 }finally{await sql.close();}
});

test("saved place appends after encoded and legacy visits without splitting transport", async () => {
  const {sql,trip,A} = await expenseBackend({timeline:true});
  try {
    await sql.query("update public.trips set start_date=current_date+1,end_date=current_date+4 where id=$1",[trip]);
    const from = randomUUID(), to = randomUUID();
    await sql.query(`insert into public.itinerary_items(id,trip_id,day_index,sort_order,type,title,start_time,end_time)
      values ($2,$1,0,1,'attraction','Morning','08:00','09:00'),
             ($3,$1,0,2,'attraction','Lunch','12:00','13:00'),
             ($4,$1,0,-1999200000,'attraction','Before',null,null),
             ($5,$1,0,15,'attraction','Legacy',null,null),
             ($6,$1,0,-1997200000,'attraction','Late',null,null)`,
      [trip,from,to,randomUUID(),randomUUID(),randomUUID()]);
    await sql.query(`insert into public.itinerary_items(trip_id,day_index,sort_order,type,title,item_type,from_item_id,to_item_id,transport_role,transport_duration_minutes)
      values ($1,0,3,'transport','Bus','transport',$2,$3,'normal_pair',30)`,[trip,from,to]);
    const read = async () => (await sql.query("select * from public.itinerary_items where trip_id=$1 order by id",[trip])).rows;
    const before = await read();
    const point = {key:randomUUID(),displayName:"Garden",note:"",type:"attraction",latitude:35,longitude:135,mapUrl:"https://www.google.com/maps?q=35,135",id:""};
    await sql.query("select set_config('request.jwt.claim.sub',$1,false)",[A]);
    await sql.exec("set role authenticated");
    await sql.query("select public.change_saved_places($1,0,array['attraction','food','hotel','transport','note'],$2)",[trip,JSON.stringify([point])]);
    await sql.query("select public.change_saved_places($1,1,null,null,$2,0)",[trip,point.key]);
    const after = await read();
    assert.deepEqual(after.filter(item=>item.title!=="Garden"),before);
    assert.equal(after.find(item=>item.title==="Garden").sort_order,nextUntimedAppendOrder(before));
    assert.deepEqual(buildTimelineVisitDisplayOrder(after).map(item=>item.title),
      ["Before","Morning","Lunch","Legacy","Late","Garden"]);
  } finally {
    await sql.close();
  }
});
