create or replace function public.change_saved_places(p_trip uuid, p_revision bigint, p_categories text[],
  p_places jsonb, p_move uuid default null, p_day integer default null)
returns public.trip_saved_places language plpgsql security definer set search_path = '' as $$
declare
  board public.trip_saved_places;
  trip public.trips;
  point jsonb;
  position integer;
  final_slot integer;
  last_rank integer;
  rank_gap integer;
  types constant text[] := array['attraction','food','hotel','transport','note'];
begin
  if auth.uid() is null or app_private.can_edit_trip(p_trip,auth.uid()) is not true then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  perform app_private.lock_itinerary_links(p_trip);
  select * into strict trip from public.trips where id=p_trip for share;
  if trip.status='settled' or trip.end_date < (now() at time zone 'Asia/Taipei')::date then
    raise exception 'Trip closed' using errcode='42501';
  end if;
  insert into public.trip_saved_places(trip_id) values(p_trip) on conflict do nothing;
  select * into strict board from public.trip_saved_places where trip_id=p_trip for update;
  if board.revision is distinct from p_revision then
    raise exception 'List changed' using errcode='PT409';
  end if;
  if p_move is not null then
    select value into strict point from jsonb_array_elements(board.places) where (value->>'key')::uuid=p_move;
    if p_day is null or p_day<0 or trip.start_date is null or trip.end_date is null
      or p_day > trip.end_date-trip.start_date then raise exception 'Invalid day'; end if;
    -- Match timelineUntimedOrdering.js under the existing itinerary lock.
    -- Only visits with both times advance the slot. Transport links never do.
    select count(*) into final_slot from public.itinerary_items
      where trip_id=p_trip and day_index=p_day and item_type is distinct from 'transport'
        and start_time is not null and end_time is not null;

    with untimed as (
      select sort_order,
        case when sort_order >= -2000000000 and sort_order < -100000000
          and sort_order % 1000000 <> 0 then sort_order + 2000000000 end as encoded
      from public.itinerary_items
      where trip_id=p_trip and day_index=p_day and item_type is distinct from 'transport'
        and (start_time is null or end_time is null)
    )
    select greatest(500000, max(case
      when encoded is null then 500000 + greatest(-100000, least(100000, coalesce(sort_order, 0)))
      when encoded / 1000000 >= final_slot then encoded % 1000000
    end)) into last_rank from untimed;

    rank_gap := least(1024, (1000000 - last_rank) / 2);
    if final_slot >= 1900 or rank_gap = 0 then
      raise exception 'order_space_exhausted' using errcode='22003';
    end if;
    position := -2000000000 + final_slot * 1000000 + last_rank + rank_gap;
    insert into public.itinerary_items(trip_id,day_index,date,sort_order,item_type,type,title,
      location,location_name,latitude,longitude,map_url,note,description,start_time,end_time)
    values(p_trip,p_day,trip.start_date+p_day,position,'visit',point->>'type',point->>'displayName',
      point->>'displayName',point->>'displayName',(point->>'latitude')::numeric,(point->>'longitude')::numeric,
      point->>'mapUrl',point->>'note',point->>'note',null,null);
    select coalesce(jsonb_agg(value order by n),'[]') into p_places
      from jsonb_array_elements(board.places) with ordinality as entries(value,n)
      where (value->>'key')::uuid<>p_move;
    p_categories := board.categories;
  else
    if (cardinality(p_categories)=5 and p_categories @> types and array_ndims(p_categories)=1
        and jsonb_typeof(p_places)='array') is not true then raise exception 'Invalid board'; end if;
    if exists (
      select from jsonb_array_elements(p_places) e
      where (e - array['key','displayName','note','type','latitude','longitude','mapUrl','id'] = '{}'::jsonb
        and jsonb_typeof(e->'displayName')='string' and length(btrim(e->>'displayName')) between 1 and 200
        and jsonb_typeof(e->'note')='string' and length(e->>'note')<=2000
        and jsonb_typeof(e->'id')='string' and (e->>'key')::uuid::text=e->>'key'
        and e->>'type'=any(types) and jsonb_typeof(e->'latitude')='number'
        and jsonb_typeof(e->'longitude')='number' and (e->>'latitude')::numeric between -90 and 90
        and (e->>'longitude')::numeric between -180 and 180
        and e->>'mapUrl' ~ '^https://www[.]google[.]com/maps[?]q=[0-9.,+Ee-]+$') is not true
    ) then raise exception 'Invalid place'; end if;
    if exists (select from jsonb_array_elements(p_places) e
      having count(*)<>count(distinct e->>'key')
        or count(*)<>count(distinct (e->'latitude',e->'longitude'))
        or count(nullif(e->>'id',''))<>count(distinct nullif(e->>'id','')))
    then raise exception 'Duplicate place' using errcode='PT409'; end if;
  end if;
  update public.trip_saved_places set revision=revision+1, categories=p_categories, places=p_places
    where trip_id=p_trip returning * into board;
  return board;
end $$;
revoke all on function public.change_saved_places(uuid,bigint,text[],jsonb,uuid,integer) from public,anon;
grant execute on function public.change_saved_places(uuid,bigint,text[],jsonb,uuid,integer) to authenticated;
