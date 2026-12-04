# Netqabel Fein

Finds the fairest place in Cairo for a group of friends to meet: the place
where the longest trip is as short as possible and nobody travels much more
than the others.

**Setup (phone only):** see [SETUP.md](SETUP.md).

## What's here

| Path | What it does |
|---|---|
| `.github/workflows/import-places.yml` | Monthly + manual import of places into Supabase |
| `scripts/fetch-places.mjs` | Downloads places from OpenStreetMap (Overpass), maps categories, de-duplicates |
| `supabase/schema.sql` | Tables: `places` (PostGIS), `travel_cache`, `import_runs` |
| `supabase/load.sql` | Loads the downloaded CSV into `places` in one transaction |
| `data/areas.json` | Cairo areas for the picker (East / Central / Giza & West) with traffic factors |

## Categories

| App | OSM tags |
|---|---|
| Eat (`food`) | amenity=restaurant, fast_food, food_court, bar |
| Coffee (`cafe`) | amenity=cafe, ice_cream |
| Wander (`fun`) | amenity=cinema, theatre · leisure=park, garden, bowling_alley, escape_game, amusement_arcade · shop=mall |
| Explore (`tour`) | tourism=museum, attraction, viewpoint, gallery · historic=* |

Place data © OpenStreetMap contributors, ODbL.
