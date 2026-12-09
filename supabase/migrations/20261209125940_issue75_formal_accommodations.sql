alter table public.accommodations
  add column stay_type text not null default 'formal',
  add column booking_status text not null default 'unbooked',
  add column booking_url text,
  add column amenities text[] not null default '{}',
  add column alternate_estimate_twd bigint,
  add constraint accommodations_stay_type_check check (stay_type in ('formal', 'alternate')),
  add constraint accommodations_booking_status_check check (booking_status in ('unbooked', 'booked')),
  add constraint accommodations_booking_url_check check (booking_url ~ '^https?://.+$'),
  add constraint accommodations_formal_expense_check check (stay_type = 'formal' or expense_id is null),
  add constraint accommodations_alternate_estimate_check check (
    alternate_estimate_twd is null or (stay_type = 'alternate' and alternate_estimate_twd >= 0)
  );

create function public.swap_accommodations(
  p_trip uuid, p_formal uuid, p_alternate uuid,
  p_formal_version timestamptz, p_alternate_version timestamptz,
  p_keep_formal_dates boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  formal_stay public.accommodations;
  alternate_stay public.accommodations;
begin
  if actor is null or not app_private.can_edit_trip(p_trip, actor) then
    raise exception '無權修改此旅程' using errcode = '42501';
  end if;

  -- Share the Timeline lock so a concurrent link or schedule write cannot
  -- interleave with clearing the two stays' links.
  perform app_private.lock_itinerary_links(p_trip);
  perform 1 from public.trips
    where id = p_trip and status is distinct from 'settled'
      and (start_date is null or end_date is null or end_date >= (now() at time zone 'Asia/Taipei')::date)
    for share;
  if not found then
    raise exception '旅程已進入結算階段' using errcode = '42501';
  end if;

  perform 1 from public.accommodations
    where trip_id = p_trip and id in (p_formal, p_alternate)
    order by id for update;
  select * into formal_stay from public.accommodations where id = p_formal and trip_id = p_trip;
  select * into alternate_stay from public.accommodations where id = p_alternate and trip_id = p_trip;
  if formal_stay.stay_type is distinct from 'formal' or alternate_stay.stay_type is distinct from 'alternate'
    or formal_stay.updated_at is distinct from p_formal_version
    or alternate_stay.updated_at is distinct from p_alternate_version then
    raise exception '住宿資料已更新，請重新選擇' using errcode = 'PT409';
  end if;
  if exists (
    select 1 from public.accommodations
      where trip_id = p_trip and id in (p_formal, p_alternate)
        and locked_by <> actor and locked_at > now() - interval '7 minutes'
  ) then
    raise exception '其中一筆住宿正在由其他成員編輯' using errcode = '55P03';
  end if;

  delete from public.itinerary_stay_links
    where trip_id = p_trip and accommodation_id in (p_formal, p_alternate);
  update public.accommodations
    set stay_type = 'alternate', expense_id = null, alternate_estimate_twd = null
    where trip_id = p_trip and id = p_formal;
  update public.accommodations
    set stay_type = 'formal', expense_id = null, alternate_estimate_twd = null,
        check_in_date = case when p_keep_formal_dates then formal_stay.check_in_date else alternate_stay.check_in_date end,
        check_out_date = case when p_keep_formal_dates then formal_stay.check_out_date else alternate_stay.check_out_date end
    where trip_id = p_trip and id = p_alternate;
  return p_alternate;
end;
$$;

revoke all on function public.swap_accommodations(uuid, uuid, uuid, timestamptz, timestamptz, boolean)
  from public, anon;
grant execute on function public.swap_accommodations(uuid, uuid, uuid, timestamptz, timestamptz, boolean)
  to authenticated;

-- Keep the public snapshot scoped to scheduled stays and its existing field allowlist.
create or replace function app_private.get_share_snapshot(share_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with link as (
    select trip_id
    from public.share_links
    where token = share_token
      and is_active = true
      and (expires_at is null or expires_at > now())
    limit 1
  ),
  trip_data as (
    select
      t.*,
      jsonb_build_object(
        'id', t.id,
        'title', coalesce(t.title, t.name),
        'name', coalesce(t.name, t.title),
        'destination', t.destination,
        'destination_country', t.destination_country,
        'destination_city', t.destination_city,
        'start_date', t.start_date,
        'end_date', t.end_date,
        'status', t.status
      ) as trip
    from public.trips t
    join link on link.trip_id = t.id
  ),
  itinerary_data as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', i.id,
          'date', (trip_data.start_date + i.day_index),
          'day_index', i.day_index,
          'item_type', i.item_type,
          'start_time', i.start_time,
          'end_time', i.end_time,
          'title', i.title,
          'type', i.type,
          'location', coalesce(i.location_name, i.location),
          'location_name', coalesce(i.location_name, i.location),
          'address', i.address,
          'map_url', i.map_url,
          'description', coalesce(i.description, i.note),
          'transportation_note', i.transportation_note,
          'transport_category', i.transport_category,
          'transport_name', i.transport_name,
          'transport_duration_minutes', i.transport_duration_minutes,
          'transport_note', i.transport_note,
          'sort_order', i.sort_order
        )
        order by i.day_index, i.start_time, i.sort_order
      ),
      '[]'::jsonb
    ) as items
    from public.itinerary_items i
    join trip_data on trip_data.id = i.trip_id
    where i.day_index >= 0
      and i.day_index < ((trip_data.end_date - trip_data.start_date) + 1)
  ),
  accommodation_data as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'name', a.name,
          'check_in_date', a.check_in_date,
          'check_out_date', a.check_out_date,
          'check_in_time', a.check_in_time,
          'check_out_time', a.check_out_time,
          'address', a.address,
          'map_url', a.map_url,
          'custom_notes', a.custom_notes
        )
        order by a.check_in_date, a.check_out_date
      ),
      '[]'::jsonb
    ) as items
    from public.accommodations a
    join link on link.trip_id = a.trip_id
    where a.stay_type = 'formal'
  ),
  guide_data as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'title', g.title,
          'description', g.description,
          'url', g.url,
          'created_at', g.created_at
        )
        order by g.created_at
      ),
      '[]'::jsonb
    ) as items
    from public.guide_items g
    join link on link.trip_id = g.trip_id
  )
  select case
    when not exists (select 1 from link) then null
    else jsonb_build_object(
      'trip', (select trip from trip_data),
      'itinerary_items', (select items from itinerary_data),
      'accommodations', (select items from accommodation_data),
      'guide_items', (select items from guide_data)
    )
  end;
$$;
