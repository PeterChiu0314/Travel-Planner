-- Extend the private Phase 6 planner at its operation dispatch only. The
-- single-day RPC retains its own allowlist and cannot submit this intent.
do $migration$
declare
  body text := pg_get_functiondef('app_private.plan_timeline_schedule_snapshot(jsonb,jsonb)'::regprocedure);
  guard text := $g$'delete_transport', 'reorder') then$g$;
  dispatch text := $d$if operation_type = 'reorder' then$d$;
begin
  if position(guard in body) = 0 or position(dispatch in body) = 0 or
     position('timeline_schedule_round_up' in body) = 0 then
    raise exception 'Unexpected Phase 6 planner version';
  end if;
  body := replace(body, guard, $g$'delete_transport', 'reorder', 'move_day') then$g$);
  execute replace(body, dispatch, $d$if operation_type = 'move_day' then
    operation_start := (operation_intent ->> 'index')::integer;
    schedule_start := case when (operation_intent ->> 'timed')::boolean then operation_start else -1 end;
    if not exists (
      select from jsonb_array_elements(visits) with ordinality
      where ordinality <= operation_start and app_private.timeline_schedule_time_state(value) = 'timed'
    ) then
      anchor_start := app_private.timeline_schedule_minutes(operation_intent ->> 'firstStart', false);
    end if;
  elsif operation_type = 'reorder' then$d$);
end;
$migration$;

-- All membership, order, duration and transport decisions come from locked
-- rows. Only the insertion anchor, revisions and confirmed effects come in.
create function public.move_timeline_visit(
  p_trip uuid, p_source integer, p_target integer, p_item uuid, p_before uuid,
  p_source_ids uuid[], p_target_ids uuid[], p_versions jsonb, p_effects jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  trip public.trips;
  moved public.itinerary_items;
  current_day integer;
  prior_ids uuid[];
  next_ids uuid[];
  slot integer;
  first_start time;
  removed uuid[];
  touched uuid[] := array[p_item];
  snapshot jsonb;
  plan jsonb;
  effects jsonb := '[]';
  patches jsonb := '[]';
  deletions uuid[] := '{}';
  changed jsonb;
  pair record;
  expected jsonb := '{}';
begin
  if auth.uid() is null or app_private.can_edit_trip(p_trip,auth.uid()) is not true then
    raise exception 'permission_denied' using errcode='42501';
  end if;
  perform app_private.lock_itinerary_links(p_trip);
  select * into strict trip from public.trips where id=p_trip for update;
  if trip.status='settled' or trip.end_date < (now() at time zone 'Asia/Taipei')::date then
    raise exception 'trip_closed' using errcode='42501';
  end if;
  if p_source is null or p_target is null or p_source=p_target or least(p_source,p_target)<0
     or trip.start_date is null or trip.end_date is null or greatest(p_source,p_target)>trip.end_date-trip.start_date then
    raise exception 'invalid_day';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_trip::text),least(p_source,p_target));
  perform pg_advisory_xact_lock(hashtext(p_trip::text),greatest(p_source,p_target));
  perform 1 from public.itinerary_items where trip_id=p_trip and day_index in (p_source,p_target)
    order by id for update;
  if jsonb_typeof(p_versions) is distinct from 'object' or
    (select count(*) from jsonb_object_keys(p_versions)) <>
    (select count(*) from public.itinerary_items where trip_id=p_trip and day_index in (p_source,p_target))
    or exists (select from public.itinerary_items where trip_id=p_trip and day_index in (p_source,p_target)
      and (updated_at is null or updated_at is distinct from (p_versions->>id::text)::timestamptz))
    or p_source_ids is distinct from app_private.timeline_day_visit_ids(p_trip,p_source)
    or p_target_ids is distinct from app_private.timeline_day_visit_ids(p_trip,p_target) then
    raise exception 'stale_manifest' using errcode='PT409';
  end if;
  select * into moved from public.itinerary_items where trip_id=p_trip and day_index=p_source and id=p_item;
  if not found or moved.item_type='transport' or moved.is_fixed or
    app_private.timeline_schedule_time_state(to_jsonb(moved)) not in ('timed','untimed') then
    raise exception 'invalid_target';
  end if;

  foreach current_day in array array[p_source,p_target] loop
    prior_ids := case when current_day=p_source then p_source_ids else p_target_ids end;
    if current_day=p_source then
      slot := array_position(prior_ids,p_item);
      next_ids := array_remove(prior_ids,p_item);
    else
      slot := case when p_before is null then cardinality(prior_ids)+1 else array_position(prior_ids,p_before) end;
      if slot is null then raise exception 'invalid_target'; end if;
      next_ids := prior_ids[1:slot-1] || array[p_item] || prior_ids[slot:];
    end if;
    expected := expected || jsonb_build_object(current_day::text,next_ids);
    select min(start_time) into first_start from public.itinerary_items where id=any(prior_ids);

    -- Remove all lost endpoints, including suspended links. Insertion only
    -- breaks a previously active pair. Unrelated suspended links survive.
    select coalesce(array_agg(t.id order by t.id),'{}') into removed
    from public.itinerary_items t
    left join public.itinerary_items a on a.id=t.from_item_id
    left join public.itinerary_items b on b.id=t.to_item_id
    where t.trip_id=p_trip and t.day_index=current_day and t.item_type='transport' and (
      (current_day=p_source and p_item in (t.from_item_id,t.to_item_id)) or
      (current_day=p_target and t.transport_role='normal_pair' and a.id=prior_ids[slot-1]
       and b.id=prior_ids[slot] and a.start_time is not null and b.start_time is not null)
    );
    deletions := deletions || removed;
    select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(i) order by array_position(next_ids,i.id),i.id),'[]'))
    into snapshot from public.itinerary_items i where i.trip_id=p_trip and
      (i.id=any(next_ids) or (i.day_index=current_day and i.item_type='transport' and i.id<>all(removed)));
    plan := app_private.plan_timeline_schedule_snapshot(snapshot,jsonb_build_object(
      'type','move_day','index',slot-1,'timed',moved.start_time is not null,'firstStart',first_start));
    if (plan->>'ok')::boolean is not true then raise exception '%',plan->>'validationError'; end if;
    effects := effects || jsonb_build_array(jsonb_build_object(
      'removedTransportIds',removed,
      'automaticUntimedItemIds',(select coalesce(jsonb_agg(value order by value),'[]')
        from jsonb_array_elements_text(plan->'automaticUntimedItemIds'))));
    -- Do not rewrite a locked Untimed row solely to normalize its rank.
    -- The final manifest check below still requires the exact visual order.
    select patches || coalesce(jsonb_agg(value),'[]') into patches
    from jsonb_array_elements(plan->'updatedItems')
    where not (value ? 'sort_order' and not (value ? 'start_time') and exists (
      select from public.itinerary_items where id=(value->>'id')::uuid and locked_by<>auth.uid()
        and locked_at>now()-interval '7 minutes'
    ));

    -- Only a changed relationship blocks edits at its endpoints. Other
    -- members can keep editing unchanged visits, even on these two days.
    for pair in
      select t.id,a.id as a_id,b.id as b_id,
        a.start_time is not null and b.start_time is not null and
          array_position(prior_ids,b.id)=array_position(prior_ids,a.id)+1 as was_active,
        a.start_time is not null and b.start_time is not null and
          not (plan->'automaticUntimedItemIds' ? a.id::text or plan->'automaticUntimedItemIds' ? b.id::text)
          and array_position(next_ids,b.id)=array_position(next_ids,a.id)+1 as now_active,
        app_private.timeline_schedule_minutes(a.end_time::text,true)+t.transport_duration_minutes as arrival_minutes,
        app_private.timeline_schedule_minutes(b.start_time::text,false) as departure_minutes
      from public.itinerary_items t
      join public.itinerary_items a on a.id=t.from_item_id
      join public.itinerary_items b on b.id=t.to_item_id
      where t.trip_id=p_trip and t.day_index=current_day and t.item_type='transport'
    loop
      if pair.id=any(removed) or pair.was_active is distinct from pair.now_active then
        touched := touched || array[pair.id,pair.a_id,pair.b_id];
        if pair.now_active and not pair.was_active and moved.start_time is null and
          pair.arrival_minutes>pair.departure_minutes then raise exception 'fixed_boundary_conflict'; end if;
      end if;
    end loop;
  end loop;

  if effects is distinct from p_effects then raise exception 'repreview_required' using errcode='PT409'; end if;
  if exists (select from public.itinerary_items where trip_id=p_trip
    and locked_by is not null and locked_by<>auth.uid() and locked_at>now()-interval '7 minutes'
    and (id=any(touched) or id=any(deletions) or id in (select (value->>'id')::uuid from jsonb_array_elements(patches)))) then
    raise exception 'item_locked' using errcode='PT409';
  end if;
  delete from public.itinerary_items where trip_id=p_trip and id=any(deletions) and item_type='transport';
  update public.itinerary_items set day_index=p_target,date=trip.start_date+p_target,updated_at=now()
    where trip_id=p_trip and id=p_item;
  for changed in select value from jsonb_array_elements(patches) loop
    update public.itinerary_items i set
      start_time=case when changed ? 'start_time' then (changed->>'start_time')::time else i.start_time end,
      end_time=case when changed ? 'end_time' then (changed->>'end_time')::time else i.end_time end,
      sort_order=coalesce((changed->>'sort_order')::integer,i.sort_order),
      from_snapshot_start_time=case when changed ? 'from_snapshot_start_time' then changed->>'from_snapshot_start_time' else i.from_snapshot_start_time end,
      from_snapshot_end_time=case when changed ? 'from_snapshot_end_time' then changed->>'from_snapshot_end_time' else i.from_snapshot_end_time end,
      from_snapshot_destination=case when changed ? 'from_snapshot_destination' then changed->>'from_snapshot_destination' else i.from_snapshot_destination end,
      to_snapshot_start_time=case when changed ? 'to_snapshot_start_time' then changed->>'to_snapshot_start_time' else i.to_snapshot_start_time end,
      to_snapshot_end_time=case when changed ? 'to_snapshot_end_time' then changed->>'to_snapshot_end_time' else i.to_snapshot_end_time end,
      to_snapshot_destination=case when changed ? 'to_snapshot_destination' then changed->>'to_snapshot_destination' else i.to_snapshot_destination end,
      updated_at=now()
    where i.trip_id=p_trip and i.day_index in (p_source,p_target) and i.id=(changed->>'id')::uuid;
    if not found then raise exception 'stale_item' using errcode='PT409'; end if;
  end loop;
  foreach current_day in array array[p_source,p_target] loop
    next_ids := app_private.timeline_day_visit_ids(p_trip,current_day);
    if to_jsonb(next_ids) is distinct from expected->current_day::text then raise exception 'invalid_manifest'; end if;
    delete from public.itinerary_route_overrides r where r.trip_id=p_trip and r.day_index=current_day
      and (array_position(next_ids,r.from_item_id) is null or
        next_ids[array_position(next_ids,r.from_item_id)+1] is distinct from r.to_item_id);
  end loop;
  return jsonb_build_object('ok',true,'itemId',p_item,'dayIndex',p_target);
end;
$$;
revoke all on function public.move_timeline_visit(uuid,integer,integer,uuid,uuid,uuid[],uuid[],jsonb,jsonb) from public,anon;
grant execute on function public.move_timeline_visit(uuid,integer,integer,uuid,uuid,uuid[],uuid[],jsonb,jsonb) to authenticated;
