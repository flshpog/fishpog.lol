# PLAN: offline GTA V completion map + achievement tracker

Source brief: `GTA V tracker prompt for Claude Code.md` (read it first, it is the spec).
This file fixes the contracts that every contributor (and every agent) must follow so the parts fit together.

## Decisions already made
- Map imagery: the user's local tile pyramid at `D:\Downloads\GTAV-Maps-master\GTAV-Maps-master\{atlas,road,satellite,street,uv}\{z}-{x}_{y}.png`.
  256 px tiles, zoom 0..7, 43x43 tiles at z7, so the full image is about 11008 x 11008 px at z7. No placeholder grid needed.
  All five styles ship as switchable base maps (`street` is checked first: if it is a transparent road/label overlay it becomes a toggleable overlay instead).
- Tiles are copied into `tiles/<style>/` inside the project (never loaded from `D:\`), so the app is self-contained.
- "Pixel" coordinates everywhere mean **z7 pixels**, origin top-left, y down.
- Story ending defaults to "not sure" in the UI. Nothing in the build depends on it.
- No build step. Plain ES modules. `package.json` only for dev server, tests, validation, tile script.
- Nothing is pushed. `tiles/` and `node_modules/` are not committed without the user's say-so (tiles are ~240 MB).

## File layout
```
index.html
css/app.css
js/main.js        boot, wiring, keyboard
js/transform.js   affine solve + inverse (pure, unit tested)
js/map.js         Leaflet map, tile layers, markers, clustering, popups, route, next-nearest
js/state.js       localStorage, schemaVersion, migrations, undo, export/import (pure core, unit tested)
js/data.js        loads all JSON, builds indexes
js/sidebar.js     layers tab, presets, filters
js/achievements.js  achievements tab + 100% tab
js/calibrate.js   calibration mode
js/search.js
js/icons.js       inline SVG shapes
js/ui.js          dialogs, toasts, drawer
data/config.json
data/layers.json
data/markers/<layerId>.json
data/achievements.json
data/completion.json
data/SOURCES.md           (each data agent writes data/sources/<name>.md; merged at the end)
scripts/dev-server.mjs  scripts/validate.mjs  scripts/make-tiles.mjs  scripts/calibrate-fit.mjs
tests/transform.test.mjs  tests/state.test.mjs      (node --test)
tiles/<style>/{z}-{x}_{y}.<ext>
vendor/leaflet/  vendor/leaflet.markercluster/
README.md  PLAN.md
```

## data/config.json
```json
{
  "tiles": {
    "size": 256, "minZoom": 0, "maxZoom": 7, "width": 11008, "height": 11008,
    "styles": [ { "id": "atlas", "name": "Atlas", "path": "tiles/atlas", "ext": "png", "overlay": false } ],
    "defaultStyle": "atlas"
  },
  "worldBounds": { "minX": 0, "maxX": 0, "minY": 0, "maxY": 0 },
  "calibration": {
    "provisional": false,
    "points": [ { "name": "landmark", "world": { "x": 0, "y": 0 }, "pixel": { "x": 0, "y": 0 } } ],
    "checkPoints": []
  }
}
```
Exactly 3 `points` feed the affine solve. `checkPoints` are extra landmarks used only to report residual error.
`worldBounds` is the world rectangle covered by the image (used by the validator).

## data/layers.json
Array of:
```json
{ "id": "spaceship", "name": "Spaceship parts", "group": "story-collectibles",
  "shape": "hexagon", "colour": "#7ee0ff", "total": 50, "need": 50,
  "defaultOn": true, "counts": true, "achievements": ["from-beyond-the-stars", "career-criminal"],
  "note": "optional UI note" }
```
- `group`: `story-collectibles` | `story-checklist` | `director` | `online` | `extras`
- `total`: number of tickable markers in `data/markers/<id>.json`. `need`: how many are needed (e.g. 14 of 57).
- `counts: false` means the layer never contributes to "needed" totals (all extras, info-only layers).
- `shape` is one of: circle, square, diamond, triangle, triangle-down, hexagon, pentagon, star, cross, plus, drop, shield, flag, ring, bolt, leaf.

## data/markers/<layerId>.json
```json
{ "layer": "spaceship", "markers": [ { ...marker } ] }
```
Marker fields (from the brief, plus optional extras):
`id` (stable, `<layerId>-NNN` zero padded, never reused), `layer`, `name`, `x`, `y`, `z` (world coords), `region`, `tip`,
`character` ("Michael" | "Franklin" | "Trevor" | "any" | array), `requires`, `time`, `underwater`, `needsAircraft`,
`achievements` (optional, overrides the layer's list), `unverified`, `sourceNote`.
Optional: `subtype` (e.g. "street-race"), `required` (S&F that count for 100%), `needs` (what Multi-Disciplined wants),
`owner`, `price`, `income`, `easyPick`, `info: true` (not tickable, not counted),
`shape: "polygon"` with `points: [[x,y],...]` for areas (x,y is then the label point).

Coordinate rules:
- World coordinates only. A coordinate must come from a source that was actually read. Never invent one.
- Confirmed by 2 independent sources (within ~15 units): `unverified: false`.
- One source only, or position estimated from a described location: `unverified: true`, and `sourceNote` says which.
- `tip` is written in our own words, one line. No copied text.

## data/achievements.json
Array of:
```json
{ "id": "from-beyond-the-stars", "name": "From Beyond the Stars", "description": "official short description",
  "mode": "story", "tags": ["solo"], "owned": false, "lockedByEnding": [],
  "layers": ["spaceship"],
  "steps": [ { "id": "s1", "type": "layer", "layer": "spaceship", "need": 50, "text": "Collect all spaceship parts" },
             { "id": "s2", "type": "manual", "text": "Hand them to Omega" } ],
  "notes": "optional" }
```
- `id` = kebab-case of the official name, punctuation dropped (`alls-fare-in-love-and-war`, `tp-industries-arms-race`, `wanted-alive-or-alive`, `kifflom`, `a-mystery-solved`, `the-big-one`).
- `mode`: story | director | online | heists | doomsday. `tags`: solo, needs-friends, quick-win, missable, grind.
- `owned: true` for the 27 the user already has. `lockedByEnding`: e.g. `["A","B"]`.

## data/completion.json
```json
{ "note": "...", "groups": [ { "id": "missions", "name": "Missions", "total": 69, "need": 69, "weight": 0,
  "items": [ { "id": "msn-001", "text": "Franklin and Lamar" } ],
  "layerLinks": [ { "layer": "spaceship", "need": 50 } ] } ] }
```

## State (localStorage key `gta5tracker`)
```json
{ "schemaVersion": 1, "collected": { "<markerId>": true }, "notes": { "<markerId>": "text" },
  "achievements": { "<id>": { "manual": true|false|null, "steps": { "<stepId>": true } } },
  "completion": { "<itemId>": true }, "ending": "unknown",
  "settings": { "layersOn": {}, "hideCollected": false, "cluster": true, "bigText": false, "character": "any", "mapStyle": "atlas", "sidebarWidth": 380 },
  "calibration": null }
```
Unknown ids in state are kept, never deleted, so data edits cannot wipe progress.

## Milestones
1. Skeleton: structure, vendored Leaflet, tiles, sidebar shell, theme, state module, dev server.
2. Calibration + spaceship layer end to end.
3. All story collectible and checklist layers.
4. Achievements tab (77) + 100% tab.
5. Online layers + extras.
6. Polish: mobile drawer, shortcuts, performance, validator, tests, README, final report.

The brief asks for a stop after milestone 2 to check alignment. Because markers are stored in world coordinates and the
transform is fitted against several landmarks with reported residuals, later data never has to be redone if alignment is off:
recalibrating in the app fixes every layer at once. Work therefore continues past milestone 2, and alignment is the first
thing to check in game.

## Work split (parallel)
| agent | owns |
|---|---|
| tiles + calibration | `tiles/`, `vendor/`, `scripts/make-tiles.mjs`, `scripts/calibrate-fit.mjs`, `data/config.json` |
| app | `index.html`, `css/`, `js/`, `tests/`, `scripts/dev-server.mjs`, `scripts/validate.mjs`, `package.json`, `README.md` |
| data 1 | spaceship, letter-scraps |
| data 2 | under-the-bridge, knife-flights, stunt-jumps |
| data 3 | nuclear-waste, sonar-dock, peyote-*, special-characters, epsilon, epsilon-tracts |
| data 4 | strangers-freaks, hobbies, random-events, properties, misc-100, `completion.json` |
| data 5 | online-stores, online-activities, gang-attacks, survivals, hidden-packages, monkey-mosaics, wildlife-photos |
| data 6 | `achievements.json` |
Each agent only writes the files it owns.
