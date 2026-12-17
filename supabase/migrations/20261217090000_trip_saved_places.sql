-- A revision covers both order and content. Clients cannot overwrite a newer list.
create table public.trip_saved_places (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  revision bigint not null default 0,
  categories text[] not null default array['attraction','food','hotel','transport','note'],
  places jsonb not null default '[]'
);
alter table public.trip_saved_places enable row level security;
revoke all on public.trip_saved_places from public, anon, authenticated;
grant select on public.trip_saved_places to authenticated;
create policy saved_place_members on public.trip_saved_places for select to authenticated
using (app_private.can_read_trip(trip_id, auth.uid()));
alter publication supabase_realtime add table public.trip_saved_places;

create function public.change_saved_places(p_trip uuid, p_revision bigint, p_categories text[],
  p_places jsonb, p_move uuid default null, p_day integer default null)
returns public.trip_saved_places language plpgsql security definer set search_path = '' as $$
declare
  board public.trip_saved_places;
  trip public.trips;
  point jsonb;
  position integer;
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
    select greatest(coalesce(max(sort_order),0),0)+1 into position from public.itinerary_items
      where trip_id=p_trip and day_index=p_day;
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
