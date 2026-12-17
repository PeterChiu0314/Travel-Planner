import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {expenseBackend} from "./helpers/expenseBackend.js";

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
