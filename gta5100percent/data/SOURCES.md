# Sources

Facts (coordinates, counts, requirements) were collected from the public sources below. Every name, tip and description in the data files is written in our own words. Official achievement names and their short in-game descriptions are the one exception.

Per-area detail is kept in `data/sources/`; it is merged here.


---

<!-- from data/sources/calibration.md -->

## Map calibration: sources and accuracy

How `data/config.json` (`calibration`, `worldBounds`, `tiles.width/height`) was worked out.
Re-run the numbers with `node scripts/calibrate-fit.mjs` (add `--config` to print the JSON block, `--check` to test the current config).

## Tile set

- Source: "GTAV-Maps" tile pyramid (MIT, Ralfs Garkaklis, 2019), five styles, `{z}-{x}_{y}.png`, 256 px tiles, z0..z7.
- Real picture size at z7 is **11000 x 11000 px**, not 43 x 256 = 11008. The last 8 px of the edge tiles are transparent (atlas, road, satellite). The `uv` style has smeared filler past 11000; it is outside the map bounds.
- Converted to WebP with `scripts/make-tiles.mjs` (quality 90, alpha kept; `street` lossless). 236.6 MB of PNG became 57.2 MB.
- `street` is a transparent street-name overlay (text only, content from z4 up), drawn to sit on the atlas. It is flagged `overlay: true`.

## Result

World (x east, y north) to z7 pixel (origin top-left, y down), least squares over 8 landmarks:

```
px =  0.884414 * x - 0.000314 * y + 5042.98
py =  0.000566 * x - 0.884656 * y + 7422.49
```

- 0.8845 px per world unit on both axes, so **1.1307 world units per z7 pixel**. No meaningful rotation (0.04 degrees) or shear.
- World origin (0, 0) is at pixel (5043.0, 7422.5).
- The 11000 px image covers world x -5703.5 .. 6738.5 and y -4047.6 .. 8394.6.

## Landmarks

Pixel positions were read by eye off the **satellite** style at z7 (enlarged 8x to 16x, reading error about 1 to 1.5 px).
World positions come from two public teleport lists. They are spots where somebody stood, so each is good to a few units at best.

- P = Pastebin "GTA V : Locations" (2016): https://pastebin.com/eEQj7Rcf
- M = Menyoo trainer source, `Locations.cpp`: https://github.com/MAFINS/MenyooSP/blob/master/Solution/source/Submenus/Teleport/Locations.cpp

### Used in the fit (well-defined points)

| Landmark | World x, y | Source | Pixel x, y | Residual (world units) | Left out of the fit, it lands within |
|---|---|---|---|---|---|
| Maze Bank Tower roof helipad | -74.98, -818.42 | P + M (0.4 apart), mean | 4977, 8146 | 0.5 | 0.9 |
| Fort Zancudo control tower | -2357.11, 3249.20 | P + M (2.3 apart), mean | 2957.6, 4546.5 | 0.4 | 3.4 |
| El Gordo lighthouse, lantern roof | 3433.66, 5175.41 | P only | 8077.5, 2846 | 0.7 | 1.8 |
| Galileo Observatory main dome | -438.80, 1076.10 | M only | 4655.5, 6471.5 | 1.8 | 2.1 |
| Bolingbroke prison, guard tower at the west wall corner | 1541.63, 2470.14 | P only | 6404.5, 5237.5 | 1.5 | 1.8 |
| Del Perro Pier Ferris wheel hub | -1664.17, -1126.53 | P ("middle"); M has the boarding spot 6.7 away | 3570.4, 8418 | 1.3 | 2.2 |
| Sandy Shores building-site crane | 1051.21, 2280.45 | M only | 5972, 5405.5 | 0.2 | 0.2 |
| RON wind farm turbine ("Windmill Top") | 2026.68, 1842.68 | M only | 6836.4, 5793.9 | 1.8 | 2.5 |

RMS 1.2 world units, worst 1.8. Leave-one-out worst 3.4.

### Check points (not in the fit, loosely defined)

For these the source point is "somewhere on" a larger object, so most of the residual is the landmark, not the transform.

| Landmark | World x, y | Source | Pixel x, y | Residual (world units) |
|---|---|---|---|---|
| Grand Senora radio telescope dish | 2034.99, 2953.11 | M | 6846, 4812 (dish centre) | 4.8 |
| Mount Chiliad summit | 450.03, 5567.58 | P + M (2.4 apart), mean | 5442, 2498 | 3.2 |
| Paleto Bay pier, end platform | -275.52, 6635.84 | M | 4800, 1555 (platform centre) | 4.7 |
| Chumash pier, end platform | -3426.68, 967.74 | M | 2019, 6567 (platform centre) | 8.3 |
| Elysian Island round storage tank | 338.20, -2715.90 | M | 5343, 9830 (tank centre) | 5.3 |
| LSIA taxiway crossing between the runways | -1336, -3044 | M ("Airport Runway", whole units) | 3862, 10114 | 0.8 |
| Northernmost islet | 24.78, 7644.10 | M ("Far North San Andreas") | 5062, 668 (islet centre) | 8.9 |

All 15 points: RMS 4.0 world units, worst 8.9. Every loosely defined source point still lands on its object (pier platform, tank roof, islet).

Also seen to land on the right object, not tabulated: Merryweather dock pier (M: 486.4, -3339.7), Kortz Center plaza (M), FIB roof (P).

## The three points in config.json

`calibration.points` holds Maze Bank helipad, Fort Zancudo control tower and the El Gordo lighthouse.
Their `world` values are the sourced ones. Their `pixel` values are the **least-squares positions**, not the raw readings, so the app's 3-point solve reproduces the 8-landmark fit exactly. The raw reading is kept next to each as `measuredPixel` (0.4 to 0.6 px away).
The other 12 landmarks are in `calibration.checkPoints` with their residuals.

## Known community projection: tested, does not fit

The widely copied Leaflet CRS for GTA V (`center_x 117.3, center_y 172.8, scale_x 0.02072, scale_y 0.0205` per 256 px at zoom 0), stretched over the 11000 px picture, misses these landmarks by 3.5 to 28 px on the fit set (RMS 15.8 px, about 18 world units) and up to 30 px on the check points. Its x scale is too large and its y scale too small for this tile set. It was not used.

## Do the five styles share one geometry?

Nearly, not exactly.

- **satellite** and **road** agree within about 2 px at the piers checked (Chumash, Paleto Bay, Merryweather dock, lighthouse islet).
- **atlas** is drawn a little north of the satellite render: coastline matching over 44 blocks gives a mean offset of +1.8 px east, -4.9 px (north), spread about 3 px each way, 8 to 10 px at a few places on the south coast. By hand: Chumash pier (-5, -5.5), Merryweather pier (-0.5, -8), lighthouse islet (-1, -3).
- **uv** is a scan-like paper map: +3.5, +1.5 px at Chumash pier, about +2, -4 at Merryweather pier. Soft edges, so only roughly measured.
- **street** follows the atlas roads.

The calibration is tied to the satellite render (the actual game world). On the default atlas style a marker therefore sits about 5 px (5 to 6 world units) south of where the atlas artwork puts the same feature, up to about 10 px in places. That is the artwork, not the transform, and one affine cannot remove it for all styles at once.

## Confidence

- Measured: 1.2 units RMS on 8 well-defined landmarks spanning x -2357..3434 and y -1127..5175, and under 9 units on 7 looser ones spanning x -3427..2035 and y -3044..7644.
- Weakest area: the far south. There is no sharply defined sourced landmark south of y -1127; the two there (LSIA taxiway crossing, Elysian tank) are check points only, at 0.8 and 5.3 units.
- Most world coordinates rest on a single list. Only Maze Bank, Fort Zancudo tower, Mount Chiliad and the Ferris wheel appear in both.
- Not verified in game. The first thing to check there is one known spot far south and one far north.

---

<!-- from data/sources/collectibles-1.md -->

## Sources: spaceship parts and letter scraps

Layers covered: `data/markers/spaceship.json` (50), `data/markers/letter-scraps.json` (50).
Only facts were taken (coordinates, counts, place names, access requirements). Every name, region and tip is written fresh.

## Coordinates (primary)

Decompiled single-player game scripts. Each script has a position function that returns one vector per collectible index (0..49).
Where the function has two variants for an index, the one the script actually uses to place the pickup (argument 0) was taken.

- https://raw.githubusercontent.com/root-cause/v-decompiled-scripts/master/spaceshipparts.c  (function `func_51`, "Position")
- https://raw.githubusercontent.com/root-cause/v-decompiled-scripts/master/letterscraps.c  (function `func_63`, "Position")
- https://raw.githubusercontent.com/Sainan/GTA-V-Decompiled-Scripts/master/decompiled_scripts/spaceshipparts.c
- https://raw.githubusercontent.com/Sainan/GTA-V-Decompiled-Scripts/master/decompiled_scripts/letterscraps.c
- https://raw.githubusercontent.com/calamity-inc/GTA-V-Decompiled-Scripts/senpai/decompiled_scripts/spaceshipparts.c and `letterscraps.c` (same content as the Sainan copy)

The two decompile projects come from different game builds and give identical values (max difference 0.001 units).
They are the same underlying game data, so they count as ONE source for the 2-source rule.

- https://itemaps.com/maps/gta-v  lists the same 100 points in the same order with x,y rounded to 0.1 (max difference 0.07 units).
  It is clearly derived from the same game data, so it is a consistency check, not an independent source.

## Coordinates (independent confirmation)

Hand-placed pins on the GTA Wiki interactive maps (pixel positions on a map image, not world coordinates):

- https://gta.wiki/w/Map:GTA_V:_Spaceship_Parts?action=raw
- https://gta.wiki/w/Map:GTA_V:_Letter_Scraps?action=raw

Method: for each layer the 50 wiki pins were matched one-to-one to the 50 script positions and a least-squares affine
transform (pixel to world) was fitted over all 50 pairs. The residual of each pin after the fit is the distance reported
in `sourceNote`. Scale came out at about 1.517 world units per pixel on both maps, with no rotation.

- Spaceship parts: median residual 6.1 units, max 29.6. 49 of 50 within about 15 units (largest accepted 17.0).
- Letter scraps: median residual 8.2 units, max 23.1. 46 of 50 within about 15 units (largest accepted 16.9).

Markers whose wiki pin is more than 17.5 units from the script coordinate are `unverified: true`:
`spaceship-044` (29.6), `letter-scraps-006` (20.7), `letter-scraps-026` (23.1), `letter-scraps-030` (20.8), `letter-scraps-033` (18.7).
In all five the wiki pin still marks the same place; the stored coordinate is the game script value.

## Numbering

`NNN` in the id is the game script index plus 1 (script order, roughly south to north). This is also the order itemaps uses.
It is NOT the GTA Wiki or PowerPyx guide numbering. Each `sourceNote` gives the matching GTA Wiki map pin number,
which follows the wiki's location table (taken from the image file number in the pin popup).

## Place names and access facts (used to write regions and tips)

- https://gta.wiki/w/Spaceship_Parts/locations  district and what the spot is (roof, cave, underwater and so on) per wiki number
- https://gta.wiki/w/Letter_Scraps/locations  same for letter scraps
- https://www.powerpyx.com/gta-v-all-spaceship-parts-locations/  parts appear only after starting Far Out; which parts are underwater or need a helicopter
- https://www.powerpyx.com/gta-v-all-letter-scraps-locations/  scraps available after Franklin and Lamar; which scraps are suggested by helicopter

## Checked and not used

- https://github.com/gta5-map/gta5-map.github.io (`locations.json`): no spaceship or letter scrap entries.
- https://gta-5-map.com/ (MapGenie): marker positions are not in the page data any more, nothing taken.
- https://www.gta5-mods.com/scripts/collectible-collector : no coordinate file published on the page, nothing taken.

## Doubts

- `underwater` is set on spaceship 2, 21, 23, 28, 31, 41 (wiki and PowerPyx both say underwater; script z values are below the nearby land variant).
- `needsAircraft` is set on spaceship 12, 15, 19, 44 (PowerPyx says helicopter required) and letter scraps 4 and 37
  (PowerPyx suggests a helicopter). PowerPyx uses its own numbering, so these were matched to our markers by place description.
  The match for letter scrap 37 (rock formation) is the least certain.
- Spaceship 34 and 38: the wiki's description text and its own map label disagree on the district, so the tips are kept vague.
  The coordinates are not affected.

---

<!-- from data/sources/collectibles-2.md -->

## Sources: under-the-bridge, knife-flights, stunt-jumps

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

---

<!-- from data/sources/collectibles-3.md -->

## Sources: collectibles-3

Layers: nuclear-waste, sonar-dock, peyote-land, peyote-air, peyote-sea, peyote-golden, special-characters, epsilon, epsilon-tracts.

Only facts (coordinates, counts, conditions) were taken. All names, regions and tips are our own wording.

## Decompiled game scripts (world coordinates)

Two separately published dumps of the game's own scripts were read, and every coordinate below was checked to be identical in both.

- https://github.com/calamity-inc/GTA-V-Decompiled-Scripts (branch `senpai`, folder `decompiled_scripts`)
- https://github.com/root-cause/v-decompiled-scripts (branch `master`)

What came from which script:

| script | used for |
|---|---|
| `ambient_sonar.c` | the 30 nuclear waste barrel positions (count confirmed: 30) |
| `vehicle_gen_controller.c` | submersible and Dinghy spawn points at the Sonar Collections Dock (dock marker position) |
| `animal_controller.c` | peyote plant table: 15 land, 6 bird, 6 sea, 7 golden; golden plant index = day of week (0 = Sunday), 05:30 to 08:00 window, fog/snow weather check; animation names confirm which pool each group is |
| `epsilontract.c` | the 10 Epsilon tract positions, in collection order |
| `launcher_epsilon.c` | start points of Epsilon missions 1 to 8; robes plus $50,000 needed for the last one |
| `epscars.c` | the five car models and the drop-off garage position |
| `epsrobes.c` | robes must be worn for 10 cumulative days |
| `epsdesert.c` | desert walk area (angled area between two points, width 2250) and the 5 mile target |
| `epsilon2.c` | $5,000 donation request text |
| `gpb_pameladrake.c` | a reference point next to Pamela Drake's spot on Vinewood Boulevard |
| `jewelry_heist.c` | Vangelico entrance position (landmark for Baygor) |
| `gpb_*.c`, `standard_global_init.c` | confirmed the special characters are placed by map data (world points), so their positions are NOT in the scripts |

Note: the two repos are two publications of the same underlying game data, not two independent measurements. Markers that rest only on them say so in `sourceNote`.

## Community map dataset (cross-check, map-space coordinates)

- https://github.com/outlawdb/gta-v-map (`data/gtav-locations.json`): hand-placed markers in map lat/lng (its entries credit PowerPyx videos).
  - Converted to world coordinates with a transform fitted against the spaceship, letter scrap and stunt jump layers of this project (median residual about 17 units).
  - Used to confirm counts (30 barrels, 10 tracts), to cross-check the tracts (all 10 within 25 units, same numbering) and roughly the barrels (its sea markers are 13 to 150 units off, 3 barrels have no clear match).
  - Only source for the five Epsilon car areas.

## Wiki pages (facts in words, no coordinates)

- https://gta.wiki/w/Sonar_Collections_Dock : price $250,000, any of the three protagonists, available after The Merryweather Heist, $23,000 per barrel, Submersible and Dinghy at the dock.
- https://gta.wiki/w/Nuclear_Waste (via search result): 30 barrels.
- https://gta.wiki/w/Epsilon_Program_(HD_Universe) : the eight mission names in order, identity evaluation on the website starts the chain, tract hunt follows the last mission.
- https://gta.wiki/w/Soapboxers : list of the soapbox characters.
- https://gta.wiki/w/Director_Mode/Actors : Special Characters category.
- Location descriptions (street names only) for the special characters:
  - https://gta.wiki/w/Andy_Moon
  - https://gta.wiki/w/Baygor
  - https://gta.wiki/w/Bill_Binder
  - https://gta.wiki/w/Clinton
  - https://gta.wiki/w/Griff
  - https://gta.wiki/w/Jerome
  - https://gta.wiki/w/Mani
  - https://gta.wiki/w/Pamela_Drake
  - https://gta.wiki/w/Graham (the Zombie)

## Other pages (search summaries or text only)

- https://www.faxagate.com/en/gaming/gta-5-director-mode-special-characters : list of the 12 characters; advice to leave and return if a character is missing. Its maps are images and were not used.
- https://www.dtgre.com/2015/09/gta-5-locations-of-all-humans.html : list of the 12 characters, unlock by walking up to them.
- Web search summaries (pages themselves could not be opened): Impotent Rage outside the comic store at North Archer Avenue and Eclipse Boulevard; Jane at the Rockford Hills City Hall fountain (another post says Cancer Way); Jesse at Del Perro Pier. These three are the weakest items in the set.
  - https://steamcommunity.com/sharedfiles/filedetails/?id=518445247 (blocked, summary only)
  - https://gamefaqs.gamespot.com/boards/634491-grand-theft-auto-v/67745355 (blocked, summary only)

## Local map tiles

- The user's own tile set (`GTAV-Maps-master`, atlas plus street-name overlay) was used to place the special characters by eye at the named street corners. Those markers are all `unverified: true`.

## Not found

- No source with world coordinates for the 12 special characters (they live in map data, not scripts).
- No time-of-day window or protagonist restriction for any special character in the sources that could be read.
- The $500 and $10,000 Epsilon donation amounts were not confirmed from a source that was read (only the $5,000 and $50,000 ones were).
- fandom, GameFAQs, TrueAchievements, namu.wiki and the Steam guide refused automated fetches.

---

<!-- from data/sources/checklist.md -->

## Sources: story 100% checklist layers

Covers `strangers-freaks`, `hobbies`, `random-events`, `properties`, `misc-100` and `completion.json`.
Only facts (coordinates, counts, prices, names of missions) were taken. Every name, region and tip is written fresh.

## Primary source: decompiled game scripts

Repository: https://github.com/root-cause/v-decompiled-scripts (branch `master`, raw files read from
`https://raw.githubusercontent.com/root-cause/v-decompiled-scripts/master/<file>`).
These are the game's own script tables, so the coordinates are the real world coordinates the game uses.
They are still one source, so markers that rest on them alone carry `unverified: true` with a `sourceNote`
starting "single source: game script". That prefix can be used to tell them apart from estimated points.

| file | what was taken |
|---|---|
| `randomchar_controller.c` | Strangers & Freaks launch table: script name, start coordinate, character mask (1 Michael, 2 Franklin, 4 Trevor), available hours. 63 entries. Three entries have no coordinate in the table (Tonya 3, Tonya 4, Mrs. Philips 2). |
| `standard_global_reg.c` | The 100% completion table: every registered line, its group, whether it counts, and the group weights (missions 55, Strangers & Freaks 10, hobbies 10, odd jobs 0, random events 5, miscellaneous 15, friend activities 5). Gives the 69 missions, the 20 Strangers & Freaks, the 42 hobby lines, 57 + 3 random event lines, 12 + 4 miscellaneous lines. |
| `standard_global_init.c` | Static map blip table: street races, sea races, offroad race starts, triathlon starts, 13 parachute jumps, shooting ranges, tennis courts, golf, darts, strip club, yoga, stock car, hunting, stunt plane trials, flight school, bars, cinemas, Chop, arms trafficking blips, and the 15 purchasable business locations. |
| `main.c` | Property price table and weekly income table (same property index as the blip table). |
| `vehicle_gen_controller.c` | Garages, hangars, helipads, marina slips: name label, price, per character vehicle slot coordinate. |
| `bailbond_launcher.c` | The four bail bond target locations. |
| `shoprobberies.c` | A store that can be held up (24/7 in Strawberry). |
| `re_*.c` (35 files) | Random events. Where a script compares its trigger point against fixed coordinates, that exact trigger point was used ("exact trigger point" in `sourceNote`). Otherwise a coordinate from the event's scene set up was used ("event scene coordinate"), which is within a short distance of the trigger. `re_abandonedcar.c` also gives the night only window. `re_securityvan.c` lists all 10 van points in order. |
| `launcher_basejumppack.c` | Confirms jumps 5 and 9 (table index 4 and 8) start at street level under a tower. |

## Secondary sources

| URL | what was taken |
|---|---|
| https://gta.wiki/w/Random_Events_in_GTA_V | Names of the 57 random events (60 in Enhanced), which characters can trigger each, the street or area for each, unlock conditions. Used to name and place the script coordinates. |
| https://gta.wiki/w/Properties_in_GTA_V | Who can buy each property, prices and weekly income. Prices and incomes agree with the game script tables. |
| https://gta.wiki/w/100%25_Completion_in_GTA_V | Cross check of the checklist. Disagrees on some counts, see below. |
| https://www.gamerguides.com/grand-theft-auto-v/guide/trophies-achievements/Guide | Multi-Disciplined needs one gold in each of six types (flight school, offroad race, sea race, shooting range, street race, triathlon). Its Strangers & Freaks list matches the game table. Requirements for the cab, arms race, bail bond, three man army and shark achievements. |
| QBCore shops config (`qbshops.txt`, fetched by another data agent into the shared scratch folder; its exact URL is in that agent's source file, I did not fetch it myself) | 24/7 Strawberry store coordinate (24.47, -1346.62), second source for the hold up store. |

## Disagreements and gaps

- Strangers & Freaks, the 20 that count. Game table and Gamer Guides agree: Tonya 5, Hao 1, Beverly 4 (Paparazzo, The Sex Tape, The Partnership, Reality Check), Barry 2 (Grass Roots - Franklin, The Smoke-In), Mary-Ann 1 (Franklin), Dom 4, Omega 2 (Far Out and The Final Frontier), Dreyfuss 1. The brief expected Beverly x5 and only Omega's last one. gta.wiki lists 24 and says some of them add no percentage.
- Hobbies total. The game table has 42 counted lines and 3 uncounted (45 registered). The brief says 59, gta.wiki says 61. Not confirmed, flagged in `completion.json`.
- Random events. Game table: 57 counted in the classic list plus 3 Enhanced ones that are also registered as counting (60). Gamer Guides gives random events 15% of the total, the game table gives 5%.
- Miscellaneous. Game table: 12 counted lines plus 4 counted friend activities. gta.wiki adds "buy stocks" and "watch TV" as required, the game table registers both as not counted.
- Mission labels `FHPB` and `DHP1` and the five assassination labels have no readable name in the script dump. Names were inferred (see notes on those items).
- No second coordinate source was found for these layers. MapGenie and gta-5-map.com store positions in their own map units, not world coordinates, and their location data could not be read.
- Estimated points (not sourced): the deep water shark spot and the prostitute spot in `misc-100`, and the three Strangers & Freaks entries with no coordinate in the game table.

---

<!-- from data/sources/online-extras.md -->

## Sources: online layers + extras

Layers: `online-stores`, `online-activities`, `gang-attacks`, `survivals`, `hidden-packages`, `monkey-mosaics`, `wildlife-photos`.
Only facts (coordinates, counts, names, times, amounts) were taken. All names, regions and tips are written fresh.

## Game script dumps (world coordinates straight from the game's own scripts)
Two separate public decompiles were read. They hold the same values (different game builds, different float rounding), so they count as ONE source, not two.
- https://github.com/calamity-inc/GTA-V-Decompiled-Scripts (branch `senpai`, `decompiled_scripts/`)
- https://github.com/root-cause/v-decompiled-scripts

| script | used for |
|---|---|
| `am_hold_up.c` | the 20 robbable stores (cash register area boxes; marker = box midpoint) |
| `photographymonkey.c` | the 50 monkey mosaic positions (`func_117(index, x, y, z, ...)`) |
| `underwaterpickups.c` | 12 underwater sites, each with one `pickup_money_case`, its position and cash amount |
| `photographywildlife.c` | the 20 animal models of the wildlife challenge; Chop is handled as the rottweiler |
| `am_armwrestling.c` | arm wrestling table positions (10 outdoor tables) |
| `am_darts.c` | Yellow Jack Inn dartboard position |
| `golf_mp.c` | Los Santos Golf Club start position |
| `launcher_tennis.c`, `tennis_network_mp.c` | tennis court list and court corners |
| `stripclub_mp.c` | Vanilla Unicorn position |
| `fm_hideout_controler.c` | checked for gang attack positions: none usable, the sites come from Rockstar cloud job data, not the script |

## FiveM resource configs (independent hand-measured world coordinates)
- https://github.com/qbcore-framework/qb-storerobbery `config.lua`: register and safe positions, second source for 17 stores
- https://github.com/qbcore-framework/qb-shops `config.lua`: 24/7, LTD, Rob's Liquor shop positions (second source for stores incl. Tataviam and Grapeseed), Ammu-Nation positions
- https://github.com/esx-framework/esx_holdup `config.lua`: store safes and the Yellow Jack Inn (second source for darts)
- https://github.com/qbcore-framework/qb-clothing `config.lua`: clothing shops and barbers
- https://github.com/iLLeniumStudios/illenium-appearance `shared/config.lua`: clothing shops, barbers, tattoo parlours
- https://github.com/esx-community/esx_tattooshop `config.lua`: tattoo parlours
- https://github.com/qbcore-framework/qb-core `shared/locations.lua`: Franklin's first house (wildlife anchor only)

## gta.wiki
- https://gta.wiki/w/Map:GTA_Online:_Convenience_Store_Robberies (raw JSON): 20 stores, chain and area names. Pixel map (8192 px), converted with an affine fit against the script positions; all 20 matched one to one, mean error 11 units, worst 46 (Sandy Shores 24/7).
- https://gta.wiki/w/Map:GTA_V:_Monkey_Mosaics (raw JSON): 50 mosaics, same method; all 50 matched one to one, mean error 7 units, worst 26.
- https://gta.wiki/w/Map:GTA_V:_Weapon_Shops (raw JSON): which Ammu-Nations have a shooting range (Pillbox Hill, Cypress Flats), position check for Pillbox Hill.
- https://gta.wiki/w/Enjoy_Your_Stay : the 10 required activities.
- https://gta.wiki/w/Gang_Attacks : 25 current sites (name, gang, time window), 35 removed, rank 18.
- https://gta.wiki/w/Survival : 32 survival jobs, unlock at rank 15 through Ron.
- https://gta.wiki/w/Wildlife_Photography_Challenge : 20 animals, where each is found, Franklin only, unlock, reward.
- https://gta.wiki/w/Monkey_Mosaics : count, editions, who can photograph.
- https://gta.wiki/w/Hidden_Packages : 11 ocean packages + 4 at the Altruist Camp.

## gtaboss.gg (map data embedded in the site's JS, world x/y)
- https://www.gtaboss.gg/gta-5-online/collectibles/gang-attacks and the map data behind https://www.gtaboss.gg/gta-5-online/map : 22 gang attack sites with x/y, area and time window. ONLY coordinate source for gang attacks.
- https://www.gtaboss.gg/gta-5/collectibles/hidden-packages : 11 underwater packages (same values as the game script) + 4 Altruist Camp ones.
- Monkey mosaic set on the same site: same 50 positions as the game script; area names.
- Landmark coordinates used only as anchors for estimated markers (Legion Square, Stab City, Paleto Cove dock, Beeker's Garage, Mount Gordo, Mirror Park, Vinewood Hills, Sandy Shores Airfield).

## Other
- https://github.com/I-E-A-I-A-I-O/SurvivalModsRemaster (release 9.1.0, `SurvivalsData/TriggerPeds.json`): start points of a story mode recreation of the online survivals. ONLY coordinate source for 11 survival markers; these are the mod's start points, not Rockstar's job triggers.
- https://www.gta5-mods.com/misc/all-online-survivals-for-gta-online-survivals-mod : which mod survival corresponds to which online job (Junkyard = Boneyard, Halloween = Farmhouse, El Burro Heights = Processed, Vanilla Unicorn = Underpass).
- https://www.playstationlifestyle.net/?p=277893 (trophy guide): second source for the 10 Enjoy Your Stay activities, rank 15 for survivals, rank 18 for gang attacks, 20 stores.

## Tried, not usable
- gtalens.com (Cloudflare block), Rockstar cloud job JSON (no content ids found): would give real gang attack and survival trigger positions.
- Decompiled `fm_hideout_controler.c` / `fm_survival_controller.c`: positions are loaded from cloud mission data.

## Known gaps and count differences
- Enjoy Your Stay needs 10 activities, not 9: the nine expected ones plus holding up a store. `layers.json` says total 9.
- Gang attacks: 22 on gtaboss, 25 current on gta.wiki. No coordinates found for the 3 wiki-only sites (Dignity Village, Cypress Flats railyards, Utopia Gardens in Mirror Park), so they have no marker.
- Survivals: gta.wiki lists 32. 13 have a marker. No coordinates found for Industrial Plant, Railyard, Sandy, Forest, Zancudo, Nuclear Silo (interior), Project 4808 A to G, Glass Heroes, Quarry, Scrapyard, Vespucci Canals, Ludendorff Cemetery, Cayo Perico.
- Hidden packages: the script has 12 underwater money cases; gta.wiki and gtaboss list 11 underwater + 4 on land at the Altruist Camp (not included, the layer is the 12 underwater ones). Package 12 ($3,000) is script only.
- Wildlife photos: every position is an estimate from a described habitat. The husky marker is only a Vinewood Hills pointer, the dog park position was not found.

---

<!-- from data/sources/achievements.md -->

## Sources: data/achievements.json

Facts (names, counts, conditions) were collected from the pages below. All step text and notes are written in our own words.
The only official text used is each achievement's name and short description, taken from the Steam list.

## Official list (names and descriptions)
- Steam global achievements, Grand Theft Auto V Enhanced (app 3240220), 77 entries:
  https://steamcommunity.com/stats/3240220/achievements

## Second source for the list
- GTA Wiki, story mode achievements: https://gta.wiki/w/Achievements_and_Trophies_in_GTA_V
- GTA Wiki, GTA Online achievements: https://gta.wiki/w/Achievements_and_Trophies_in_GTA_Online

The wiki pages together cover the same achievements. Small wording differences from Steam (Steam wording was used):
- Dialling Digits: wiki says "Call for gang backup", Steam says "Call for a Backup Helicopter".
- Decorated: wiki says "Platinum Rewards", Steam says "Platinum Awards".
- Vinewood Visionary / Majestic: the story page omits the "or enter Director Mode N times" half; the Online page and Steam include it.
- Cryptozoologist: wiki says "Unlock all the animals.", Steam says "You unlocked all animals for use in Director Mode... or did you?".
- Solid Gold, Baby!: wiki omits the word "any".
- Hidden story and heist achievements: tense differs slightly ("Complete" vs "You completed").

## Requirement details
- PowerPyx trophy guide and roadmap (Solid Gold total, Multi-Disciplined, Sightseer, Three Man Army, Kifflom, TP Industries, bail bonds, Numero Uno list, Enjoy Your Stay list, online tips, missables):
  https://www.powerpyx.com/gta-v-trophy-guide-roadmap/
- Gamer Guides trophy guide (Solid Gold total of 116, 100% structure): https://www.gamerguides.com/grand-theft-auto-v/guide/trophies-achievements
- GTA Wiki, Numero Uno: https://gta.wiki/w/Numero_Uno
- GTA Wiki, Enjoy Your Stay: https://gta.wiki/w/Enjoy_Your_Stay
- GTA Wiki, Multi-Disciplined: https://gta.wiki/w/Multi-Disciplined
- GTA Wiki, Solid Gold, Baby!: https://gta.wiki/w/Solid_Gold,_Baby!
- GTA Wiki, Three Man Army: https://gta.wiki/w/Three_Man_Army
- GTA Wiki, Kifflom!: https://gta.wiki/w/Kifflom!
- GTA Wiki, The Truth mission series (Epsilon chain, amounts, cars, robes, walk): https://gta.wiki/w/The_Truth_(mission_series)
- GTA Wiki, 100% completion: https://gta.wiki/w/100%25_Completion_in_GTA_V
- GTA Wiki, Peyote Plants (15 land, 6 air, 6 sea; Cryptozoologist needs 21; golden peyote conditions): https://gta.wiki/w/Peyote_Plants_in_GTA_V
- GTA Wiki, Cryptozoologist: https://gta.wiki/w/Cryptozoologist
- GTA Wiki, Director Mode (location list): https://gta.wiki/w/Director_Mode
- GTA Wiki, Director Mode actors (27 story characters, 21 animals, special characters): https://gta.wiki/w/Director_Mode/Actors
- GTA Wiki, Location Scout (27 locations): https://gta.wiki/w/Location_Scout
- GTA Wiki, Mastermind: https://gta.wiki/w/Mastermind
- GTA Wiki, The Doomsday Heist (preps, setups, Criminal Mastermind II/III/IV): https://gta.wiki/w/The_Doomsday_Heist
- GTA Wiki, finale pages (elite challenge targets):
  https://gta.wiki/w/The_Data_Breaches
  https://gta.wiki/w/The_Bogdan_Problem
  https://gta.wiki/w/The_Doomsday_Scenario
- Trophies Hunter guide collections (aggregated community guides and comments):
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/location-scout
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/cryptozoologist
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/numero-uno
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/elitist
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/masterminds
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/ensemble-piece
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/enjoy-your-stay
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/live-a-little
  https://trophieshunter.com/games/grand-theft-auto-v-xbox/achievements/humans-of-los-santos

## Could not be read (worth checking by hand)
- Rockstar Support, "Numero Uno Achievement/Trophy not unlocking in Grand Theft Auto Online". The page timed out; only a search engine summary was seen.
  https://support.rockstargames.com/articles/688iNKPNi7PMQDb43vurIS/numero-uno-achievement-trophy-not-unlocking-in-grand-theft-auto-online
- Blocked or erroring during research: gta.fandom.com, trueachievements.com, exophase.com, gtabase.com, sportskeeda.com, a Steam guide for Numero Uno (id 2450402247).

## Unverified items in achievements.json
- numero-uno (whole achievement): 15 mode list agrees across GTA Wiki and PowerPyx, but the official Rockstar article could not be read and may list different or narrower conditions (Rockstar Created jobs only). Player counts for Rally and Team Deathmatch are disputed.
- backseat-driver: 2 or 4 players needed, sources differ.
- enjoy-your-stay: 10 activities agreed by three sources, but whether darts is solo, and several unlock quirks, are disputed.
- solid-gold-baby: total golds available is 115 in one guide and 116 in another.
- ensemble-piece: the 27 character list is confirmed by two sources; the ending A/B lock is inferred from which protagonist starts the side missions.
- location-scout step s12 (Paleto Bay): in one of the two lists only.
- tp-industries-arms-race s2, s3: the 5 air + 5 ground split is from one guide.
- dialling-digits s1: unlock rank from one guide.
- run-like-the-wind s2: apartment and idle details from one guide.
- the-midnight-club s2: "solo does not count" from one guide.
- elitist s1: Act I target is 5:30 and 78 kills in two sources, 5:20 and 75 in one translated guide. All elite targets can change with patches.
- animal-lover s1: whether a sea plant alone gives a usable Director Mode animal is not confirmed.
- cryptozoologist s4: guides differ on whether entering Director Mode as an animal is needed after the 21 plants.
- san-andreas-sightseer s3: the "about 95% including sea" figure is from one guide.
