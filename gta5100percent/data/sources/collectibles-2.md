# Sources: under-the-bridge, knife-flights, stunt-jumps

Only facts (coordinates, counts, area names, trigger sizes) were taken. All names and tips are our own wording.

## Under the bridge (50) and knife flights (15)

1. Decompiled game script `flyunderbridges`
   - https://raw.githubusercontent.com/root-cause/v-decompiled-scripts/master/flyunderbridges.c
   - https://raw.githubusercontent.com/Sainan/GTA-V-Decompiled-Scripts/master/decompiled_scripts/flyunderbridges.c
     (same file is mirrored at calamity-inc/GTA-V-Decompiled-Scripts; all copies carry identical values)
   - Taken: the script's table of 70 challenge points (world x, y, z), used as the marker position;
     the two trigger gates per challenge (used only to describe opening width, height and flight axis in tips);
     which indices are knife flights (33-36 and 50-60, 15 in total); the rule that knife flights need a plane
     rolled on its side while bridges accept a plane or helicopter; the 25 bridge / 8 knife thresholds for 100%.
   - Indices 65 and 66 are extra activation points for bridge index 29 (the long Elysian Island span), not separate challenges.
   - Indices 2 (910, -401), 8 (608, -1335) and 37 (338, -2758) are in the script table but appear on neither
     community map, which each list exactly 50 bridges. They are left out. See "doubtful" below.

2. gta.wiki interactive map data (marker pixel positions on an 8192 px map image, plus area name per marker)
   - https://gta.wiki/w/Map:GTA_V:_Under_the_Bridge?action=raw
   - https://gta.wiki/w/Map:GTA_V:_Knife_Flights?action=raw
   - Taken: marker positions as an independent position check, and the area name used for `region`.

3. danharper/GTAV `locations.json` (marker lat/lng on a Google-Maps style GTA V map, numbered 1..50 and 1..15)
   - https://raw.githubusercontent.com/danharper/GTAV/master/locations.json
   - Taken: marker positions as a second independent position check, and the numbering (our ids follow its order).

## Stunt jumps (50)

1. DevTestingPizza/StuntJumpsFiveM `stuntjumps.json` (FiveM resource that re-creates the 50 stock jumps)
   - https://raw.githubusercontent.com/DevTestingPizza/StuntJumpsFiveM/master/StuntJumpsFiveM/StuntJumpsFiveM/stuntjumps.json
   - Taken: take-off trigger (two corner points) and landing zone for each jump, in world coordinates.
     Marker x, y, z is the midpoint of the take-off trigger. Landing zone is used only for the heading,
     distance and height difference mentioned in tips.
   - This is the only source found that carries exact world coordinates for the jumps.

2. gta.wiki interactive map data
   - https://gta.wiki/w/Map:GTA_V_%26_GTA_Online:_Unique_Stunt_Jumps?action=raw
   - Taken: marker positions as a position check, and the area name used for `region`.

3. danharper/GTAV `locations.json` (same file as above)
   - Taken: marker positions as a position check, and the numbering (ids follow its "Stunt Jump #n" order).

## How the map sources were compared

Sources 2 and 3 store map-image positions, not world coordinates. For each site one affine transform
(map position to world x, y) was fitted by least squares over all 115 of its markers against the
coordinate-bearing sources, then every marker was converted and its distance to the sourced point measured.
The gta.wiki fit is tight (typically 2 to 15 units off). The danharper markers are placed more loosely
(often 10 to 40 units off, a few far more), so for a handful of items its number was assigned by elimination;
the `sourceNote` says so where that happened.

- Bridges and knife flights: `unverified: false` when a converted map marker lies within 40 units of the script point.
  All 65 pass.
- Stunt jumps: `unverified: false` when a converted map marker lies within 15 units of the take-off midpoint.
  37 pass. The other 13 are within 16 to 35 units of the gta.wiki marker, which confirms the jump but not the
  exact point, so they are flagged `unverified: true` with "single source" in `sourceNote`.

## Doubtful

- The three extra script bridge indices (2, 8, 37) were excluded because no guide map shows them. Their trigger
  boxes are in the script, but the script only runs where the map places an activation point for it, and that
  placement data was not read. Most likely they are unused leftovers; not verified in game.
- Numbering follows danharper/GTAV, which may differ from other guides (gta.wiki uses a different order; the
  gta.wiki marker id is recorded in each `sourceNote` for cross-reference).
- Tip figures (opening width and height, jump distance and height drop, flight or take-off direction) are derived
  from trigger geometry in the sources, not measured in game. Vehicle advice in tips is our own judgement.
- Searched without finding usable world coordinates: mapgenie (gta-5-map.com, locations not exposed in the page),
  the single-player decompiled scripts for stunt jump definitions (not found in startup, initial, main,
  main_persistent, standard_global_init, startup_positioning or freemode).
