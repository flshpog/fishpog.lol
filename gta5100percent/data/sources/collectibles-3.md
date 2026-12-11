# Sources: collectibles-3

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
