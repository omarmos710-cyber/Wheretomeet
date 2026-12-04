# Netqabel Fein

Finds the fairest place in Cairo for a group of friends to meet: the place
where the longest trip is as short as possible and nobody travels much more
than the others.

**Setup (phone only):** see [SETUP.md](SETUP.md).

## How it works

Everything is static: no server, no database, no API keys, no cost.

| Path | What it does |
|---|---|
| `app/index.html` | The whole app: map (MapLibre), the three steps, the fairness scoring |
| `app/data/places.json` | Places in Greater Cairo from OpenStreetMap (one per line) |
| `app/data/map.json` | Main roads and the Nile for the map |
| `app/data/matrix.json` | Pre-computed driving times between ~2 km cells (OSRM) |
| `app/data/areas.json` | Areas for the picker (East / Central / Giza & West) with traffic factors |
| `.github/workflows/build-data.yml` | Rebuilds the three data files monthly, or on demand |
| `scripts/` | The scripts that workflow runs |

### Fairness

For every candidate: `score = longest trip + 0.6 × (longest − shortest)`; lowest wins.
Candidates are the places of the chosen kinds inside the box around everyone
(plus a buffer); the 60 best by straight-line fairness get real travel times.

Travel time = OSRM free-flow driving time between the two cells, plus the short
hop inside each cell, × the areas' traffic factors × 1.3, + 4 min (car).
Transit is 1.7× slower + 14 min. Without an OSRM time the app estimates:
road ≈ straight line × 1.3, then minutes per km × traffic.

No ratings: there is no free source without a card, so none are shown.

## Categories

| App | OSM tags |
|---|---|
| Eat (`food`) | amenity=restaurant, fast_food, food_court, bar |
| Coffee (`cafe`) | amenity=cafe, ice_cream |
| Wander (`fun`) | amenity=cinema, theatre · leisure=park, garden, bowling_alley, escape_game, amusement_arcade · shop=mall |
| Explore (`tour`) | tourism=museum, attraction, viewpoint, gallery · historic=* |

Place data © OpenStreetMap contributors, ODbL.
