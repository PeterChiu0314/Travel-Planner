-- Moving a timed visit can shift the encoded slot of an otherwise unchanged
-- Untimed visit. Preserve the peer's rank, lock, content and editor version.
create function app_private.is_untimed_slot_rebase(previous integer, next integer)
returns boolean language sql immutable strict set search_path = '' as $$
  select previous >= -2000000000 and previous < -100000000
     and next >= -2000000000 and next < -100000000
     and previous <> next and mod(previous,1000000) <> 0
     and mod(previous,1000000) = mod(next,1000000)
$$;
revoke all on function app_private.is_untimed_slot_rebase(integer,integer) from public,anon,authenticated;

create function app_private.touch_itinerary_item_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Only the owner of the cross-day RPC can opt into this path. A client
  -- setting the transaction flag cannot suppress normal version changes.
  if current_setting('app_private.timeline_slot_rebase',true) = old.id::text
    and current_user = (
      select pg_get_userbyid(proowner) from pg_proc where oid =
        'public.move_timeline_visit(uuid,integer,integer,uuid,uuid,uuid[],uuid[],jsonb,jsonb)'::regprocedure
    ) then
    if old.item_type = 'visit' and old.start_time is null and old.end_time is null
      and old.locked_by <> auth.uid() and old.locked_at > now() - interval '7 minutes'
      and app_private.is_untimed_slot_rebase(old.sort_order,new.sort_order)
      and (to_jsonb(new) - 'sort_order') = (to_jsonb(old) - 'sort_order')
    then
      return new;
    end if;
  end if;
  new.updated_at := now();
  return new;
end
$$;
revoke all on function app_private.touch_itinerary_item_version() from public,anon,authenticated;
drop trigger touch_itinerary_items_updated_at on public.itinerary_items;
create trigger touch_itinerary_items_updated_at before update on public.itinerary_items
for each row execute function app_private.touch_itinerary_item_version();

do $migration$
declare
  helper text := replace(pg_get_functiondef('app_private.cross_day_updates(jsonb,jsonb,uuid)'::regprocedure), E'\r\n', E'\n');
  rpc text := replace(pg_get_functiondef('public.move_timeline_visit(uuid,integer,integer,uuid,uuid,uuid[],uuid[],jsonb,jsonb)'::regprocedure), E'\r\n', E'\n');
  old_slot text := $old$        if visual_slot <> bucket.slot then
          if required then raise exception 'item_locked' using errcode='PT409'; end if;
          continue;
        end if;$old$;
  old_guard text := $old$and (id=any(touched) or id=any(deletions) or id in (select (value->>'id')::uuid from jsonb_array_elements(patches)))) then$old$;
  old_loop text := $old$  for changed in select value from jsonb_array_elements(patches) loop$old$;
begin
  if position(old_slot in helper)=0 or position(old_guard in rpc)=0 or position(old_loop in rpc)=0
    or position('deletions := deletions || removed;' in rpc)=0 then
    raise exception 'Unexpected #77 planner or RPC version';
  end if;
  execute replace(helper,old_slot,$new$        if visual_slot <> bucket.slot then
          if not required then continue; end if;
          if bucket.slot >= 1900 then raise exception 'order_space_exhausted'; end if;
          new_order := -2000000000 + bucket.slot * 1000000 + visual_rank;
          if app_private.is_untimed_slot_rebase(original,new_order) is not true then
            raise exception 'item_locked' using errcode='PT409';
          end if;
          updates := app_private.timeline_schedule_put_update(updates,
            jsonb_build_object('id',item->>'id','sort_order',new_order));
        end if;$new$);

  rpc := replace(rpc,old_guard,$new$and (id=any(touched) or id=any(deletions) or exists (
      select from jsonb_array_elements(patches)
      where (value->>'id')::uuid=itinerary_items.id and not (
        value - 'id' - 'sort_order' = '{}' and itinerary_items.item_type='visit'
        and itinerary_items.start_time is null and itinerary_items.end_time is null
        and app_private.is_untimed_slot_rebase(itinerary_items.sort_order,(value->>'sort_order')::integer) is true
      )))) then$new$);
  rpc := replace(rpc,old_loop,$new$  for changed in select value from jsonb_array_elements(patches) loop
    if changed - 'id' - 'sort_order' = '{}' and (changed->>'id')::uuid <> p_item
      and exists (select from public.itinerary_items i where i.id=(changed->>'id')::uuid
        and i.trip_id=p_trip and i.day_index in (p_source,p_target)
        and i.item_type='visit' and i.start_time is null and i.end_time is null
        and i.locked_by<>auth.uid() and i.locked_at>now()-interval '7 minutes'
        and app_private.is_untimed_slot_rebase(i.sort_order,(changed->>'sort_order')::integer) is true)
    then
      declare prior_setting text := current_setting('app_private.timeline_slot_rebase',true);
      begin
        perform set_config('app_private.timeline_slot_rebase',changed->>'id',true);
        update public.itinerary_items i set sort_order=(changed->>'sort_order')::integer
        where i.id=(changed->>'id')::uuid and i.trip_id=p_trip;
        if not found then raise exception 'stale_item' using errcode='PT409'; end if;
        perform set_config('app_private.timeline_slot_rebase',coalesce(prior_setting,''),true);
      end;
      continue;
    end if;$new$);
  execute rpc;
end;
$migration$;
