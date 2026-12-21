-- One definition for the preflight, one-time cleanup and the post-insert check.
create function app_private.invalid_timeline_transports(p_trip uuid, p_day integer)
returns setof uuid language sql stable set search_path = '' as $$
  with board as materialized (
    select app_private.timeline_day_visit_ids(p_trip,p_day) as ids
  )
  select t.id
  from public.itinerary_items t cross join board
  left join public.itinerary_items a on a.id=t.from_item_id
  left join public.itinerary_items b on b.id=t.to_item_id
  where t.trip_id=p_trip and t.day_index=p_day and t.item_type='transport'
    and (a.start_time is not null and a.end_time is not null
      and b.start_time is not null and b.end_time is not null
      and array_position(board.ids,b.id)=array_position(board.ids,a.id)+1) is not true
$$;
revoke all on function app_private.invalid_timeline_transports(uuid,integer) from public,anon,authenticated;

-- Reuse the single-day RPC's transaction, version checks, confirmation
-- and expense-safe deletion. New visits keep their supplied time slot.
do $migration$
declare
  body text := pg_get_functiondef('app_private.apply_timeline_schedule_operation(uuid,integer,uuid,jsonb,jsonb,uuid[],jsonb,jsonb,jsonb,uuid[],uuid[])'::regprocedure);
  dispatch text := $old$  plan := app_private.plan_timeline_schedule_snapshot(snapshot, operation_intent);$old$;
begin
  if position(dispatch in body)=0 or position('  -- preview_result is intentionally' in body)=0
    or position('''delete_transport'', ''reorder'') then' in body)=0 then
    raise exception 'Unexpected single-day RPC version';
  end if;
  body := replace(body, $old$'delete_transport', 'reorder') then$old$, $new$'delete_transport', 'reorder', 'insert_visit') then$new$);
  body := replace(body, $old$      and item.item_type <> 'transport'
      and item.locked_by is not null$old$, $new$      and item.item_type <> 'transport'
      and operation_type <> 'insert_visit'
      and item.locked_by is not null$new$);
  body := replace(body, dispatch, $new$  if operation_type = 'insert_visit' then
    payload_row := jsonb_populate_record(null::public.itinerary_items, target_payload);
    if target_item_id is null or payload_row.item_type is distinct from 'visit'
      or payload_row.start_time is null or payload_row.end_time is null
      or payload_row.start_time >= payload_row.end_time
      or exists (select from public.itinerary_items i
        where i.trip_id=target_trip_id and i.day_index=target_day_index and i.item_type='visit'
          and i.start_time < payload_row.end_time and i.end_time > payload_row.start_time)
    then raise exception 'invalid_time_range'; end if;
    insert into public.itinerary_items (
      id,trip_id,day_index,date,sort_order,item_type,type,title,location,note,cost,
      start_time,end_time,location_name,address,map_url,latitude,longitude,description,transportation_note,is_fixed
    )
    select target_item_id,t.id,target_day_index,t.start_date+target_day_index,
      (cardinality(current_visit_ids)+1)*10,'visit',payload_row.type,payload_row.title,
      payload_row.location,payload_row.note,coalesce(payload_row.cost,0),
      payload_row.start_time,payload_row.end_time,payload_row.location_name,payload_row.address,
      payload_row.map_url,payload_row.latitude,payload_row.longitude,payload_row.description,
      payload_row.transportation_note,coalesce(payload_row.is_fixed,false)
    from public.trips t where t.id=target_trip_id and t.status<>'settled'
      and t.end_date >= (now() at time zone 'Asia/Taipei')::date;
    if not found then raise exception 'trip_closed'; end if;
    select jsonb_build_object('ok',true,'updatedItems','[]'::jsonb,'automaticUntimedItemIds','[]'::jsonb,
      'requiresConfirmation',count(*)>0,'removedTransportIds',coalesce(jsonb_agg(id order by id),'[]'))
    into plan from app_private.invalid_timeline_transports(target_trip_id,target_day_index) as broken(id);
  else
    plan := app_private.plan_timeline_schedule_snapshot(snapshot, operation_intent);
  end if;$new$);
  -- An insert already exists inside the transaction. A mismatch must roll
  -- the whole statement back instead of returning the normal preview result.
  body := replace(body, $old$  if coalesce((plan ->> 'requiresConfirmation')::boolean, false) and confirmed_major_effect is null then$old$,
  $new$  if operation_type='insert_visit' and (confirmed_major_effect is not null or (plan->>'requiresConfirmation')::boolean)
      and confirmed_major_effect is distinct from major_effect then
    raise exception 'repreview_required' using errcode='PT409';
  end if;
  if exists (
    select from public.itinerary_items i
    where i.trip_id=target_trip_id and i.day_index=target_day_index
      and i.locked_by<>auth.uid() and i.locked_at>now()-interval '7 minutes'
      and (plan->'affectedItemIds' ? i.id::text or exists (
        select from public.itinerary_items t where t.trip_id=target_trip_id and t.day_index=target_day_index
          and normalized_removed_ids ? t.id::text and i.id in (t.id,t.from_item_id,t.to_item_id)
      ))
  ) then raise exception 'item_locked' using errcode='PT409'; end if;
  if coalesce((plan ->> 'requiresConfirmation')::boolean, false) and confirmed_major_effect is null then$new$);
  body := replace(body, '  elsif target_payload is not null and operation_type in',
    '  elsif target_payload is not null and not (normalized_removed_ids ? target_item_id::text) and operation_type in');
  if position('operation_type=''insert_visit'' and' in body)=0 or position('not (normalized_removed_ids ?' in body)=0 then
    raise exception 'Missing insert rollback or upsert guard';
  end if;
  execute body;
end;
$migration$;

-- Old import clients can still supply interrupted or Untimed pairs.
do $migration$
declare
  body text := pg_get_functiondef('public.import_trip_timeline_v1(jsonb)'::regprocedure);
  marker text := $old$      where item.id = to_visit_id$old$;
  insert_pos integer;
begin
  insert_pos := position(marker in body);
  if insert_pos=0 then raise exception 'Missing import endpoints'; end if;
  insert_pos := insert_pos - 1 + position('      insert into public.itinerary_items (' in substring(body from insert_pos));
  if insert_pos < position(marker in body) then raise exception 'Missing import insert'; end if;
  execute overlay(body placing $new$      if to_position <> from_position + 1 or from_visit_row.start_time is null
        or to_visit_row.start_time is null or from_visit_row.end_time is null or to_visit_row.end_time is null
      then continue; end if;

$new$ from insert_pos for 0);
end;
$migration$;

-- Freeze the candidate set before deleting. The existing native expense
-- trigger unlinks each removed card and advances its link revision.
do $cleanup$
declare
  board record;
  broken uuid[];
begin
  for board in select distinct trip_id,day_index from public.itinerary_items
      where item_type='transport' order by trip_id,day_index loop
    perform app_private.lock_itinerary_links(board.trip_id);
    perform pg_advisory_xact_lock(hashtext(board.trip_id::text),board.day_index);
    perform 1 from public.itinerary_items where trip_id=board.trip_id and day_index=board.day_index order by id for update;
    broken := array(select app_private.invalid_timeline_transports(board.trip_id,board.day_index));
    if exists (select from public.itinerary_items where id=any(broken)
      and locked_by is not null and locked_at>now()-interval '7 minutes') then
      raise exception 'item_locked';
    end if;
    delete from public.itinerary_items where id=any(broken) and item_type='transport';
    if exists (select from app_private.invalid_timeline_transports(board.trip_id,board.day_index)) then
      raise exception 'Transport cleanup changed board adjacency';
    end if;
  end loop;
end;
$cleanup$;

-- Only after inventory and cleanup, retire the historical order override.
do $migration$
declare
  body text := pg_get_functiondef('app_private.timeline_day_visit_ids(uuid,integer)'::regprocedure);
  first_pos integer := position('  -- Preserve the client visual adapter' in body);
  next_pos integer := position('  return result_ids;' in body);
begin
  if first_pos=0 or next_pos<=first_pos then raise exception 'Unexpected visit ordering version'; end if;
  body := overlay(body placing '' from first_pos for next_pos-first_pos);
  first_pos := position('  transport_row public.itinerary_items%rowtype;' in body);
  next_pos := position('begin' in body);
  if first_pos=0 or next_pos<=first_pos then raise exception 'Unexpected visit order declarations'; end if;
  execute overlay(body placing '' from first_pos for next_pos-first_pos);
end;
$migration$;
