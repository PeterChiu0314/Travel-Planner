-- Remove broken pairs before scheduling, then account for overflow after
-- the existing Phase 6 fixed-boundary and midnight calculations.
do $migration$
declare
  body text := pg_get_functiondef('app_private.plan_timeline_schedule_snapshot(jsonb,jsonb)'::regprocedure);
  first_pos integer;
  next_pos integer;
begin
  body := replace(body, E'\r\n', E'\n');
  if position('if operation_type = ''move_day'' then' in body) = 0
    or position('suspended_ids := suspended_ids' in body) = 0
    or position('fixed_boundary_transport_minutes' in body) = 0 then
    raise exception 'Unexpected Phase 6 planner version';
  end if;

  -- A historical invalid pair cannot become active through restoration or reorder.
  body := replace(body, $old$  if operation_type = 'move_day' then$old$, $new$
  for transport in select value from jsonb_array_elements(transports) loop
    if transport->>'transport_role' = 'normal_pair' and not exists (
      select from jsonb_array_elements(original_visits) with ordinality as source(item_data, seq)
      where source.item_data->>'id' = transport->>'from_item_id'
        and original_visits->(source.seq::int)->>'id' = transport->>'to_item_id'
        and app_private.timeline_schedule_time_state(source.item_data) = 'timed'
        and app_private.timeline_schedule_time_state(original_visits->(source.seq::int)) = 'timed'
    ) then
      removed_ids := removed_ids || jsonb_build_array(transport->>'id');
    end if;
  end loop;
  if operation_type = 'move_day' then$new$);

  body := replace(body, $old$    upserted_transport := transport ||$old$, $new$    if removed_ids ? transport_id
      or app_private.timeline_schedule_time_state(visits -> from_index) <> 'timed'
      or app_private.timeline_schedule_time_state(visits -> to_index) <> 'timed' then
      return jsonb_build_object('ok',false,'validationError','invalid_transport');
    end if;
    upserted_transport := transport ||$new$);
  body := replace(body, $old$    removed_ids := removed_ids || jsonb_build_array(transport_id);$old$,
    $new$    if not (removed_ids ? transport_id) then
      removed_ids := removed_ids || jsonb_build_array(transport_id);
    end if;$new$);

  first_pos := position('    if from_index is null or to_index is null then continue; end if;' in body);
  next_pos := position('    if valid_adjacency then' in body);
  if first_pos = 0 or next_pos <= first_pos then raise exception 'Missing transport classification'; end if;
  body := overlay(body placing $new$    valid_adjacency := from_index is not null and to_index = from_index + 1
      and app_private.timeline_schedule_time_state(visits -> from_index) = 'timed'
      and app_private.timeline_schedule_time_state(visits -> to_index) = 'timed';
    if valid_adjacency is not true then
      removed_ids := removed_ids || jsonb_build_array(transport->>'id');
      if upserted_transport->>'id' = transport->>'id' then upserted_transport := null; end if;
      continue;
    end if;
$new$ from first_pos for next_pos-first_pos);
  body := replace(body,'Classify preserved-but-suspended transports and refresh pair snapshots.',
    'Remove pairs invalidated by overflow and refresh surviving snapshots.');
  body := replace(body, $old$  suspended_ids jsonb := '[]'::jsonb;$old$, '');
  body := replace(body, '  blocked_by_untimed boolean;', '');
  body := replace(body, $old$        'suspendedTransportIds', '[]'::jsonb,$old$, '');
  body := replace(body, $old$    'suspendedTransportIds', suspended_ids,$old$, '');
  first_pos := position('  for transport_id in select value #>> ''{}'' from jsonb_array_elements(suspended_ids)' in body);
  if first_pos = 0 then raise exception 'Missing legacy transport effects'; end if;
  next_pos := position('  end loop;' in substring(body from first_pos));
  body := overlay(body placing '' from first_pos for next_pos + length('  end loop;') - 1);
  body := replace(body, '  for transport_id in select value #>> ''{}'' from jsonb_array_elements(removed_ids)', $new$
  select coalesce(jsonb_agg(id order by id),'[]') into removed_ids
  from (select distinct value as id from jsonb_array_elements_text(removed_ids)) as deleted;
  for transport_id in select value #>> '{}' from jsonb_array_elements(removed_ids)$new$);
  if position('suspended_ids' in body) > 0 or position('removed_ids ? transport_id' in body) = 0 then
    raise exception 'Incomplete planner replacement';
  end if;
  execute body;
end;
$migration$;

-- Keep the RPC's membership, locks, final manifest and route cleanup. The
-- wrapper sees the original boards, the planner sees their new membership.
do $migration$
declare
  body text := pg_get_functiondef('public.move_timeline_visit(uuid,integer,integer,uuid,uuid,uuid[],uuid[],jsonb,jsonb)'::regprocedure);
  first_pos integer;
  next_pos integer;
begin
  body := replace(body, E'\r\n', E'\n');
  first_pos := position('    -- Remove all lost endpoints' in body);
  next_pos := position('    select jsonb_build_object(''items''' in body);
  if first_pos = 0 or next_pos <= first_pos then raise exception 'Missing cross-day pair check'; end if;
  body := overlay(body placing $new$    select coalesce(array_agg(t.id order by t.id),'{}') into removed
    from public.itinerary_items t
    left join public.itinerary_items a on a.id=t.from_item_id
    left join public.itinerary_items b on b.id=t.to_item_id
    where t.trip_id=p_trip and t.day_index=current_day and t.item_type='transport'
      and (a.start_time is not null and a.end_time is not null
        and b.start_time is not null and b.end_time is not null
        and array_position(prior_ids,b.id)=array_position(prior_ids,a.id)+1
        and array_position(next_ids,b.id)=array_position(next_ids,a.id)+1) is not true;
$new$ from first_pos for next_pos-first_pos);
  body := replace(body, '    effects := effects || jsonb_build_array(jsonb_build_object(', $new$
    select array_agg(distinct id order by id) into removed
    from unnest(removed || array(select value::uuid from jsonb_array_elements_text(plan->'removedTransportIds'))) as ids(id);
    removed := coalesce(removed,'{}');
    deletions := deletions || removed;
    effects := effects || jsonb_build_array(jsonb_build_object($new$);
  first_pos := position('    -- Only a changed relationship' in body);
  next_pos := position('  if effects is distinct from p_effects' in body);
  if first_pos = 0 or next_pos <= first_pos or position('deletions := deletions || removed;' in body)=0 then
    raise exception 'Missing cross-day effects';
  end if;
  body := overlay(body placing $new$    for pair in
      select from_item_id, to_item_id from public.itinerary_items
      where trip_id=p_trip and day_index=current_day and id=any(removed)
    loop
      touched := touched || array[pair.from_item_id,pair.to_item_id];
    end loop;
  end loop;

$new$ from first_pos for next_pos-first_pos);
  execute body;
end;
$migration$;
