# Sources: online layers + extras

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
