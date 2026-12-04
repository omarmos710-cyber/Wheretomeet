-- Loads out/places.csv (made by scripts/fetch-places.mjs) into the places table.
-- Run by the import workflow with psql. All or nothing: one transaction.
\set ON_ERROR_STOP on

begin;

create temp table staging (
  id text, name text, name_en text, name_ar text, category text, kind text,
  lat double precision, lng double precision, cuisine text, opening_hours text,
  website text, phone text, area text
) on commit drop;

\copy staging from 'out/places.csv' with (format csv, header true)

insert into places as p
  (id, name, name_en, name_ar, category, kind, lat, lng, geom,
   cuisine, opening_hours, website, phone, area, updated_at)
select id, name, nullif(name_en, ''), nullif(name_ar, ''), category, kind, lat, lng,
       st_setsrid(st_makepoint(lng, lat), 4326)::geography,
       nullif(cuisine, ''), nullif(opening_hours, ''), nullif(website, ''),
       nullif(phone, ''), nullif(area, ''), now()
from staging
on conflict (id) do update set
  name = excluded.name, name_en = excluded.name_en, name_ar = excluded.name_ar,
  category = excluded.category, kind = excluded.kind,
  lat = excluded.lat, lng = excluded.lng, geom = excluded.geom,
  cuisine = excluded.cuisine, opening_hours = excluded.opening_hours,
  website = excluded.website, phone = excluded.phone, area = excluded.area,
  updated_at = now();

-- Places that disappeared from OpenStreetMap (closed, merged) are removed.
delete from places where id not in (select id from staging);

insert into import_runs (counts)
select jsonb_object_agg(category, n)
from (select category, count(*) as n from places group by category) s;

commit;
