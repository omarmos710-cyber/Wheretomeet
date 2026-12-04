-- Netqabel Fein — database schema.
-- Safe to run many times: the import workflow runs it before every import.

set client_min_messages = warning;

create extension if not exists postgis;

-- Every place we can suggest, from OpenStreetMap.
create table if not exists places (
  id            text primary key,            -- OSM id, e.g. "node/123456"
  name          text not null,               -- display name (English if known)
  name_en       text,
  name_ar       text,
  category      text not null check (category in ('food', 'cafe', 'fun', 'tour')),
  kind          text,                        -- raw OSM type, e.g. "restaurant", "museum"
  lat           double precision not null,
  lng           double precision not null,
  geom          geography(Point, 4326) not null,
  cuisine       text,
  opening_hours text,
  website       text,
  phone         text,
  area          text,                        -- nearest known area, e.g. "Zamalek"
  rating        real,                        -- stays empty: no free rating source
  rating_count  integer,
  updated_at    timestamptz not null default now()
);

create index if not exists places_geom_idx on places using gist (geom);
create index if not exists places_category_idx on places (category);

-- Cached travel times, so we spend as little free routing quota as possible.
create table if not exists travel_cache (
  key        text primary key,               -- "car:lat,lng>lat,lng" rounded
  minutes    real not null,
  source     text not null,                  -- "ors", "osrm" or "estimate"
  created_at timestamptz not null default now()
);

-- One row per import, with the count per category.
create table if not exists import_runs (
  id      bigserial primary key,
  run_at  timestamptz not null default now(),
  counts  jsonb not null
);

-- Lock the tables: only the server (which uses the database password) can read
-- or write. The public "anon" key gets nothing.
alter table places       enable row level security;
alter table travel_cache enable row level security;
alter table import_runs  enable row level security;
