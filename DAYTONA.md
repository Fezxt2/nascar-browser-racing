# Daytona tri-oval

Choose Daytona in Play or Career, then choose daylight or night. Both sessions use the same circuit, race logic and Career round. The old query strings `?map=day` and `?map=night` still work.

In Settings, open **การเลี้ยวบนมือถือ · Steering**. Arrows are the default. In wheel mode, rotate the rim or drag the centre horizontally. Releasing the wheel returns the steering to zero. A second finger can operate the gas or brake. The browser stores this choice alongside camera and sound settings when local storage is available.

## Course data and assumptions

The [Daytona International Speedway media guide, page 39](https://www.daytonainternationalspeedway.com/wp-content/uploads/sites/1003/2021/03/05/2020_DIS_Media_Guide.pdf#page=41) provides the primary dimensions.

| Feature | In-game measurement |
| --- | --- |
| Plan distance around the reference line | 4,023.36 m (2.5 mi) |
| Racing surface across the slope | 12.192 m (40 ft) |
| Turn radius and banking | 304.8 m (1,000 ft), 31° |
| Banking at start and finish | 18° |
| Straight pit road | 487.68 m × 18.288 m, 43 stalls |

This is an original procedural reconstruction from published measurements and visual references. No survey mesh was available. The guide's rounded sections total 12,800 ft for a 13,200 ft lap. The layout uses the 3,400 ft backstretch listed by [Jayski](https://www.jayski.com/nascar-cup-series/2018-daytona-500-race-info-page/) and fits tangent chutes between a 570 m front arc and the turns. The layout preserves the lap length and turn radii. The 3° straight banking, transitions, apron, pit connectors and infield buildings are modelled approximations. The infield roads are scenery. Racing follows the oval.

## Driving and tests

The reference distance starts at the finish line and increases counterclockwise. Cars travel a longer distance up the bank than on the inside. The road mesh, minimap, AI, gate and pit route share the same coordinates. Press P or tap PIT ahead of the entrance. The car slows, uses its assigned stall, services for six seconds and merges back into the race. Crossing the line via the pits counts once.

Run the geometry, traffic and service checks with Node.js. Start a static server at the repository root on port 4173 for the Playwright tests. Chromium must be installed for Playwright.

```sh
node scripts/test-daytona.mjs
node scripts/smoke-test-daytona.mjs
node scripts/smoke-test-shared.mjs
node scripts/smoke-test-season.mjs
```
