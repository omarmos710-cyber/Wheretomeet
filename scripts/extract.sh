#!/usr/bin/env bash
# Cuts Greater Cairo out of the Egypt OpenStreetMap file and exports the
# places and the map lines we need as GeoJSON sequences.
# Usage: scripts/extract.sh egypt.osm.pbf
set -euo pipefail
IN="$1"
mkdir -p osm
osmium extract --overwrite -b 30.78,29.8,31.8,30.27 --strategy smart "$IN" -o osm/cairo.osm.pbf

osmium tags-filter --overwrite osm/cairo.osm.pbf \
  nwr/amenity=restaurant,fast_food,cafe,food_court,ice_cream,bar,cinema,theatre \
  nwr/leisure=park,garden,bowling_alley,escape_game,amusement_arcade \
  nwr/shop=mall \
  nwr/tourism=museum,attraction,viewpoint,gallery \
  nwr/historic \
  -o osm/pois.osm.pbf
osmium export --overwrite osm/pois.osm.pbf -f geojsonseq -u type_id \
  --format-option=print_record_separator=false -o osm/pois.geojsonseq

osmium tags-filter --overwrite osm/cairo.osm.pbf \
  w/highway=motorway,trunk,primary,secondary,tertiary \
  w/waterway=river \
  -o osm/lines.osm.pbf
osmium export --overwrite osm/lines.osm.pbf -f geojsonseq -u type_id \
  --geometry-types=linestring \
  --format-option=print_record_separator=false -o osm/lines.geojsonseq

wc -l osm/pois.geojsonseq osm/lines.geojsonseq
