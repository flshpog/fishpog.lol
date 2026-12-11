# Map calibration: sources and accuracy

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
