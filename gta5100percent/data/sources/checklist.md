# Sources: story 100% checklist layers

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
