# GTA V 100% tracker

An offline completion map and achievement tracker for GTA V Enhanced (PC). One page with every collectible and checklist spot on a map, all 77 achievements, and the in-game 100% checklist.

- No account, no sign-in, no backend, no analytics.
- No network requests at runtime. Leaflet, the tiles and the data are all in this folder. It works with the wifi off.
- Progress is saved in your browser (localStorage) and can be exported to a file.

## Run it

Browsers will not load the data files from a double-clicked `index.html`, so it needs a tiny local server. Either of these works, neither installs anything:

```
npm run dev
```

then open the address it prints (http://localhost:5173/). Or, without Node:

```
python -m http.server 5173
```

### On your phone

```
npm run dev:lan
```

prints a second address such as `http://192.168.1.20:5173/`. Open that on a phone on the same wifi. Plain `npm run dev` only listens on this computer.

Progress is stored per browser and per address, so the phone and the PC each keep their own copy. Move progress between them with Export and Import (below).

Other options: `node scripts/dev-server.mjs --port 8080`, or set `PORT`.

## Using it

- **Map layers** tab: tick layers on and off, see `collected / total` for each. The arrow on a layer opens its note and filters (required only, buyer, type). Presets, show all / none / only uncollected, and a character filter that dims what that character cannot do.
- **Click a marker**: tip, requirements, coordinates (with copy), a big tick box, your own note, the achievements it counts toward, and **Next nearest** to chain pickups.
- **Achievements** tab: all 77. The 27 already owned start ticked. Steps linked to a map layer fill in by themselves, and the achievement ticks itself when every step is done. You can always tick or untick by hand. **Show on map** turns on only that achievement's layers and zooms to what is left.
- **100%** tab: the in-game checklist with an estimated percentage. The Rockstar Social Club checklist is the source of truth if numbers disagree.
- **Route** (button on the map): click where you are, get a rough nearest-first path through what is left in the visible layers. It is not an optimal route.
- Faded marker with a green check: collected. Dashed ring: the position is unverified (one source only, or estimated).

### Shortcuts

| Key | Does |
|---|---|
| `/` | Search markers, achievements and steps |
| `1` `2` `3` | Map layers, Achievements, 100% |
| `H` | Hide or show collected markers |
| `M` | Next map style |
| `Esc` | Close the popup, search, route or calibration |
| `Ctrl+Z` | Undo the last change (the last 10 are kept) |
| `?` | Show this list |

## Back up and restore

- **Export**: button at the bottom of the sidebar. Saves `gta-progress-YYYY-MM-DD.json`.
- **Import**: Settings, then Import. You get a preview of what would change first, then choose **Replace** (this device matches the file exactly) or **Merge** (only adds, nothing ticked is lost). Both can be undone.
- **Reset**: Settings, then Reset. You have to type `RESET`. View settings and calibration are kept.

Everything is stored under one localStorage key, `gta5tracker`, with a `schemaVersion`. Progress is stored by marker id only, so editing the data files never wipes it, and ids that are no longer in the data are kept rather than deleted. If the browser refuses to store anything (some private modes), the app keeps working in memory and shows a banner telling you to export.

## Swap or add a map style

Tiles live in `tiles/<style>/{z}-{x}_{y}.<ext>`: 256 px tiles, zoom 0 to 7, where zoom 7 is the full image and each lower zoom is that image halved.

1. Cut your image into that layout. `npm run tiles` runs `scripts/make-tiles.mjs` (see the top of that file for its options).
2. Add the style to `tiles.styles` in `data/config.json`:
   ```json
   { "id": "mymap", "name": "My map", "path": "tiles/mymap", "ext": "webp", "overlay": false }
   ```
   `overlay: true` makes it a see-through layer that can be switched on over any base map (like the street names).
3. Set `tiles.defaultStyle` if it should be the one that opens first, and `tiles.width` / `tiles.height` if the full image is not 11008 px.
4. If the new image is not framed exactly like the old one, recalibrate.

Markers are stored in in-game world coordinates, never pixels, so a new image never means redoing the data.

## Recalibrate

The map is aligned by three point pairs in `data/config.json` (`calibration.points`): an in-game world position and the matching pixel on the zoom-7 image. An affine transform is solved from them, so any scale, offset or rotation is handled.

The three points currently in use are the Maze Bank Tower roof helipad, the Fort Zancudo control tower and the El Gordo lighthouse. The `checkPoints` list (Galileo Observatory dome, Mount Chiliad summit, Paleto Bay pier, Del Perro Ferris wheel, LSIA and others) is only used to report how far off the fit is elsewhere.

If markers sit a little off:

1. Settings, then **Calibration mode**. The panel shows the world and pixel coordinates under the cursor.
2. Press **Replace** on one of the three points, zoom in and click the exact spot on the map.
3. Type the in-game world X and Y of that spot and save. Every layer moves at once.
4. Repeat for the other points if needed. Pick three places far apart that form a triangle, not a line.
5. The result is saved on this device. Press **Copy config JSON** and paste it over `data/config.json` to make it permanent for every device.

**Back to config.json** throws away the calibration saved on the device. While `calibration.provisional` is `true` in the config, the app shows a warning chip on the map.

## Checks

```
npm test          unit tests: coordinate transform round trips, state migration, progress maths
npm run validate  data checks: unique ids, id prefixes, counts against layers.json, bounds,
                  achievement and layer links, empty tips, 77 achievements with 27 owned,
                  unverified count per layer
npm run validate -- --unverified   also lists every unverified marker id
```

## Files

```
index.html  css/app.css
js/main.js         boot, wiring, keyboard, backup dialogs
js/map.js          Leaflet map, tiles, markers, clustering, popups, next nearest, route
js/sidebar.js      map layers tab
js/achievements.js achievements tab and 100% tab
js/calibrate.js    calibration mode
js/search.js       search
js/state.js        saved state, migrations, undo, export/import (pure core, tested)
js/progress.js     counting rules (pure, tested)
js/transform.js    world <-> pixel affine transform (pure, tested)
js/data.js  js/icons.js  js/ui.js
data/              config, layers, markers per layer, achievements, 100% checklist, sources
scripts/           dev-server, validate, make-tiles, calibrate-fit
tests/             node --test
tiles/  vendor/    map tiles, Leaflet 1.9.4 and Leaflet.markercluster 1.5.3
```

Adding a save-format change later: add a step to `MIGRATIONS` in `js/state.js` and raise `SCHEMA_VERSION`. Never edit an old step.

## Layer report

| Layer | Expected | Found (tickable) | Info only | Unverified | Sources |
|---|---|---|---|---|---|
| Spaceship parts | 50 | 50 |  | 1 | game script + GTA Wiki map pins |
| Letter scraps | 50 | 50 |  | 4 | game script + GTA Wiki map pins |
| Under the bridge | 50 | 50 |  | 0 | game script + two community maps |
| Knife flights | 15 | 15 |  | 0 | game script + two community maps |
| Stunt jumps | 50 | 50 |  | 13 | FiveM stunt jump dataset + GTA Wiki map |
| Nuclear waste | 30 | 30 |  | 0 | game script (count confirmed by a community map) |
| Sonar Collections Dock | 1 (info) | 0 | 1 | 0 | game script, GTA Wiki |
| Peyote: land animals | 15 | 15 |  | 0 | game script |
| Peyote: birds | 6 | 6 |  | 0 | game script |
| Peyote: sea animals | 6 | 6 |  | 0 | game script |
| Director Mode special characters | 12 | 12 |  | 12 | GTA Wiki descriptions, placed by eye |
| Strangers & Freaks | 20 required | 63 |  | 3 | game script launch table, Gamer Guides |
| Hobbies & pastimes | 42 lines | 41 | 9 | 0 | game script blip and completion tables |
| Random events | 57 | 57 | 7 | 64 | game event scripts, GTA Wiki names |
| Epsilon program | open | 14 | 1 | 5 | game script; cars from one community map |
| Properties for sale | open | 25 | 3 | 0 | game script, GTA Wiki |
| Misc 100% spots | open | 15 | 16 | 2 | game script blip table |
| Online: stores to rob | 20 | 20 |  | 0 | game script + FiveM configs + GTA Wiki map |
| Online: Enjoy Your Stay activities | 9 | 10 |  | 0 | game script, FiveM configs |
| Online: gang attacks | open | 22 |  | 22 | gtaboss.gg map data |
| Online: survivals | open | 13 |  | 13 | a survival recreation mod, GTA Wiki |
| Golden peyote | 7 | 7 |  | 0 | game script |
| Hidden packages | 12 | 12 |  | 0 | game script, gtaboss.gg |
| Monkey mosaics | 50 | 50 |  | 0 | game script + GTA Wiki map |
| Wildlife photography | 20 | 20 |  | 20 | game script (animal list), estimated habitats |
| Epsilon tracts | 10 | 10 |  | 0 | game script + a community map |

700 markers in 26 layers, 159 flagged unverified (dashed ring on the map). `npm run validate -- --unverified` lists every one. Full source list: `data/SOURCES.md`.

### How "unverified" was decided
A position read from the game's own decompiled scripts counts as confirmed when a second source agrees the item is at that place. Positions from a single community source, or estimated from a described location, are flagged.

### Check these in game
- **Map alignment.** The fit is about 1.2 world units on 8 landmarks, tied to the satellite style. The atlas artwork is drawn about 5 px north of it, so on atlas a marker sits roughly 5 to 6 units south of the drawn feature. The far south (airport, docks) has the fewest landmarks.
- **Director Mode special characters.** 11 of 12 are placed by eye from street descriptions (50 to 200 units of error). No time-of-day or protagonist limits were found.
- **Wildlife photos, gang attacks, survivals.** All estimated or single-source. Only 13 of 32 survivals and 22 of 25 gang attacks have a marker; the rest had no coordinates in any source reached.
- **Random events.** Coordinates are game data, but event names were matched to positions by geography. Enhanced also counts Duel, Sea Plane and Monkey Mosaic; they are info markers.
- **Stunt jumps.** 13 rest on one exact-coordinate source. Tip directions are computed from trigger geometry (jump 38 disagrees with the wiki).
- **Under the bridge.** The game script holds 53 entries; three that are on no community map were left out.
- **Strangers & Freaks.** The game table counts Beverly x4 and Omega x2 toward the 20, which differs from the original brief.
- **Hobbies.** 42 counted lines are confirmed; the "59 total" is not (the game table has 45, the wiki says 61).
- **Animal Lover.** Director Mode has no sea animals, so a sea peyote plant alone may not unlock it.
- **Numero Uno, Backseat Driver, Solid Gold, Baby! (115 or 116 golds), Ensemble Piece ending lock.** Flagged unconfirmed in the achievements tab.
- **Golden peyote.** The game script also requires foggy or snowy weather.
- **Not tested:** a real phone, touch dragging of the drawer, and the Merge import in a browser.

### Ideas for later (not built)
- A small per-style offset so atlas markers line up as well as satellite ones.
- The remaining survivals and gang attacks once a coordinate source turns up.
- Real Director Mode character positions from the game map data.
- A print or share view of what is left.
