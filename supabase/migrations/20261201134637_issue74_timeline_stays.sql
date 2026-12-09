alter table public.accommodations
  alter column check_in_date drop not null,
  alter column check_out_date drop not null,
  add unique (trip_id, id);

create unique index if not exists itinerary_stay_trip_item_key on public.itinerary_items(trip_id, id);
create table public.itinerary_stay_links (
  itinerary_item_id uuid primary key,
  trip_id uuid not null,
  accommodation_id uuid not null,
  foreign key (trip_id, itinerary_item_id) references public.itinerary_items(trip_id,id) on delete cascade,
  foreign key (trip_id, accommodation_id) references public.accommodations(trip_id,id) on delete cascade
);
create index itinerary_stay_by_stay on public.itinerary_stay_links(trip_id, accommodation_id);
alter table public.itinerary_stay_links enable row level security;
revoke all on public.itinerary_stay_links from public, anon, authenticated;
grant select on public.itinerary_stay_links to authenticated;
create policy trip_members_read_stay_links on public.itinerary_stay_links for select to authenticated
using (app_private.can_read_trip(trip_id, auth.uid()));
alter publication supabase_realtime add table public.itinerary_stay_links;

create function public.set_itinerary_stay(p_trip uuid, p_item uuid, p_expected_stay uuid,
  p_item_version timestamptz, p_stay uuid, p_new jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  destination public.itinerary_items;
  current_stay uuid;
begin
  if auth.uid() is null or not app_private.can_edit_trip(p_trip, auth.uid()) then
    raise exception '無權修改此旅程' using errcode='42501';
  end if;
  perform app_private.lock_itinerary_links(p_trip);
  perform 1 from public.trips where id=p_trip and status is distinct from 'settled'
    and (start_date is null or end_date is null or end_date >= (now() at time zone 'Asia/Taipei')::date) for share;
  if not found then raise exception '旅程已進入結算階段' using errcode='42501'; end if;
  select * into strict destination from public.itinerary_items where id=p_item and trip_id=p_trip for update;
  if destination.item_type='transport' or (destination.is_fixed and destination.start_time is not null)
    or (destination.locked_by <> auth.uid() and destination.locked_at > now()-interval '7 minutes') then
    raise exception '目前無法編輯此行程卡';
  end if;
  select accommodation_id into current_stay from public.itinerary_stay_links where itinerary_item_id=p_item;
  if current_stay is distinct from p_expected_stay or destination.updated_at is distinct from p_item_version then
    raise exception '行程或關聯已更新，請重新選擇' using errcode='PT409';
  end if;
  if p_new is not null then
    if p_stay is not null or nullif(trim(p_new->>'name'),'') is null then raise exception '請填寫住宿名稱'; end if;
    insert into public.accommodations(trip_id,name,address,check_in_date,check_out_date,check_in_time,check_out_time)
    values(p_trip,trim(p_new->>'name'),nullif(trim(p_new->>'address'),''),
      nullif(p_new->>'check_in_date','')::date,nullif(p_new->>'check_out_date','')::date,
      nullif(p_new->>'check_in_time','')::time,nullif(p_new->>'check_out_time','')::time)
    returning id into p_stay;
  end if;
  if p_stay is null then
    delete from public.itinerary_stay_links where itinerary_item_id=p_item;
  else
    insert into public.itinerary_stay_links values(p_item,p_trip,p_stay)
    on conflict(itinerary_item_id) do update set accommodation_id=excluded.accommodation_id;
  end if;
  return p_stay;
end;
$$;
revoke all on function public.set_itinerary_stay(uuid,uuid,uuid,timestamptz,uuid,jsonb) from public,anon;
grant execute on function public.set_itinerary_stay(uuid,uuid,uuid,timestamptz,uuid,jsonb) to authenticated;

create or replace function public.apply_timeline_schedule_operation(
  target_trip_id uuid,
  target_day_index integer,
  target_item_id uuid,
  target_payload jsonb,
  operation_intent jsonb,
  expected_visit_ids uuid[],
  item_updated_at_baselines jsonb,
  confirmed_major_effect jsonb default null,
  preview_result jsonb default null,
  slot_item_ids uuid[] default null,
  package_source_item_ids uuid[] default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  moved_stays public.itinerary_stay_links[];
  moved_links expense_stage_b.expense_itinerary_links[];
begin
  if auth.uid() is null or not app_private.can_edit_trip(target_trip_id, auth.uid()) then
    raise exception 'permission_denied';
  end if;
  perform app_private.lock_itinerary_links(target_trip_id);
  result := app_private.apply_timeline_schedule_operation(
    target_trip_id, target_day_index, target_item_id, target_payload, operation_intent,
    expected_visit_ids, item_updated_at_baselines, confirmed_major_effect, preview_result,
    slot_item_ids, package_source_item_ids
  );
  if result->>'ok' = 'true' and operation_intent->>'type' = 'reorder'
     and slot_item_ids is distinct from package_source_item_ids then
    with moved as (
      delete from public.itinerary_stay_links link
      using unnest(slot_item_ids, package_source_item_ids) as slots(destination, source)
      where link.trip_id=target_trip_id and link.itinerary_item_id=slots.source and slots.source<>slots.destination
      returning link.*
    ) select array_agg(moved::public.itinerary_stay_links) into moved_stays from moved;
    insert into public.itinerary_stay_links(itinerary_item_id,trip_id,accommodation_id)
      select slot_item_ids[array_position(package_source_item_ids,link.itinerary_item_id)],target_trip_id,link.accommodation_id
      from unnest(moved_stays) link;
    -- The planner validates the permutation. Each source ID identifies the
    -- package's old slot and the paired slot ID is its new home.
    with moved as (
      delete from expense_stage_b.expense_itinerary_links link
      using unnest(slot_item_ids, package_source_item_ids) as slots(destination, source)
      where link.trip_id = target_trip_id and link.itinerary_item_id = slots.source
        and slots.source <> slots.destination
      returning link.*
    )
    select array_agg(row(moved.expense_id, moved.trip_id, moved.itinerary_item_id)::expense_stage_b.expense_itinerary_links)
      into moved_links from moved;
    if moved_links is not null then
      insert into expense_stage_b.expense_itinerary_links(expense_id, trip_id, itinerary_item_id)
      select link.expense_id, link.trip_id, slot_item_ids[array_position(package_source_item_ids, link.itinerary_item_id)]
      from unnest(moved_links) as link;
      perform app_private.bump_expense_link_revisions(array(select link.expense_id from unnest(moved_links) as link));
    end if;
  end if;
  return result;
end;
$$;

