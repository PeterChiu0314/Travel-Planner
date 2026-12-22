-- Replace only cross-day rank normalization. Keep time and transport patches
-- from the shared planner and derive ranks from the locked snapshot.
create function app_private.cross_day_updates(snapshot jsonb, plan jsonb, moved_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  updates jsonb;
  bucket record;
  item jsonb;
  pos integer;
  original integer;
  visual_slot integer;
  visual_rank integer;
  required boolean;
  positions integer[];
  ranks integer[];
  mandatory boolean[];
  depth integer;
  gap integer;
  step integer;
  new_order integer;
begin
  select coalesce(jsonb_object_agg(value->>'id', value - 'sort_order'), '{}')
    into updates from jsonb_array_elements(plan->'updatedItems')
    where (value - 'sort_order' - 'id') <> '{}';

  for bucket in
    with visits as (
      select value as row_data, ordinality,
        value->>'start_time' is not null and
          not (plan->'automaticUntimedItemIds' ? (value->>'id')) as timed
      from jsonb_array_elements(snapshot->'items') with ordinality
      where value->>'item_type' <> 'transport'
    ), placed as (
      select *, count(*) filter (where timed) over (order by ordinality)::integer as slot,
        count(*) filter (where timed) over ()::integer as timed_count
      from visits
    )
    select slot, timed_count, array_agg(row_data order by ordinality) as entries
    from placed where not timed group by slot, timed_count
  loop
    -- Match crossDaySlotOrders. Bound each gap by two preserved ranks,
    -- including virtual ranks 0 and 1000000 at the edges.
    positions := array[0];
    ranks := array[0];
    mandatory := array[false];
    depth := 1;
    for pos in 1..cardinality(bucket.entries)+1 loop
      item := bucket.entries[pos];
      required := true;
      visual_rank := 1000000;
      if item is not null then
        if (item->>'id')::uuid = moved_id or item->>'start_time' is not null then continue; end if;
        required := coalesce((item->>'locked_by')::uuid <> auth.uid()
          and (item->>'locked_at')::timestamptz > now() - interval '7 minutes', false);
        original := coalesce((item->>'sort_order')::integer, 0);
        if original >= -2000000000 and original < -100000000 and mod(original,1000000) <> 0 then
          visual_slot := least((original + 2000000000) / 1000000, bucket.timed_count);
          visual_rank := mod(original + 2000000000,1000000);
        else
          visual_slot := bucket.timed_count;
          visual_rank := 500000 + greatest(-100000,least(100000,original));
        end if;
        if visual_slot <> bucket.slot then
          if required then raise exception 'item_locked' using errcode='PT409'; end if;
          continue;
        end if;
      end if;
      loop
        gap := pos - positions[depth];
        if visual_rank - ranks[depth] >= gap or (gap = 1 and visual_rank = ranks[depth]) then
          depth := depth + 1;
          positions[depth] := pos;
          ranks[depth] := visual_rank;
          mandatory[depth] := required;
          exit;
        end if;
        exit when not required;
        if mandatory[depth] then raise exception 'item_locked' using errcode='PT409'; end if;
        if depth = 1 then raise exception 'order_space_exhausted'; end if;
        depth := depth - 1;
      end loop;
    end loop;

    for i in 2..depth loop
      step := (ranks[i] - ranks[i-1]) / (positions[i] - positions[i-1]);
      for j in positions[i-1]+1..positions[i]-1 loop
        if bucket.slot >= 1900 then raise exception 'order_space_exhausted'; end if;
        item := bucket.entries[j];
        new_order := -2000000000 + bucket.slot * 1000000 + ranks[i-1] + step * (j - positions[i-1]);
        if new_order is distinct from (item->>'sort_order')::integer then
          updates := app_private.timeline_schedule_put_update(updates,
            jsonb_build_object('id', item->>'id', 'sort_order', new_order));
        end if;
      end loop;
    end loop;
  end loop;
  return (select coalesce(jsonb_agg(value order by key),'[]') from jsonb_each(updates));
end;
$$;
revoke all on function app_private.cross_day_updates(jsonb,jsonb,uuid) from public,anon,authenticated;

do $migration$
declare
  body text := pg_get_functiondef('public.move_timeline_visit(uuid,integer,integer,uuid,uuid,uuid[],uuid[],jsonb,jsonb)'::regprocedure);
  old_block text := $old$    -- Do not rewrite a locked Untimed row solely to normalize its rank.
    -- The final manifest check below still requires the exact visual order.
    select patches || coalesce(jsonb_agg(value),'[]') into patches
    from jsonb_array_elements(plan->'updatedItems')
    where not (value ? 'sort_order' and not (value ? 'start_time') and exists (
      select from public.itinerary_items where id=(value->>'id')::uuid and locked_by<>auth.uid()
        and locked_at>now()-interval '7 minutes'
    ));$old$;
begin
  body := replace(body, E'\r\n', E'\n');
  old_block := replace(old_block, E'\r\n', E'\n');
  if position(old_block in body) = 0 then raise exception 'Unexpected move_timeline_visit version'; end if;
  execute replace(body, old_block,
    '    patches := patches || app_private.cross_day_updates(snapshot, plan, p_item);');
end;
$migration$;
