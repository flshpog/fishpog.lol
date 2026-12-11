# Sources: spaceship parts and letter scraps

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
