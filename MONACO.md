# Monaco — GT Racing Motor Academy (no pit)
The original source is the user-supplied `gt_racing_motor_academy_-_monaco.glb` (7,040,504 bytes; SHA-256 `3b002b52b0f43252659372a8f0bae101cdcfa96183cdc44d4b90cbe646fd89b8`). The GLB contains 14 materials and 13 textures. The runtime requires this exact original GLB because its collision profiles are model-specific.

## Model hosting
Upload the unchanged file to `assets/monaco.glb` on this branch. A local file chooser is also available in the Monaco menu if the hosted asset is absent. Without the exact model, the track fails closed and does not show a fabricated replacement.

## Course
The `tex_11400` road surface was rasterized and skeletonized, and a closed loop excluding connecting side streets and the optional branch loop was sampled against its source triangles. The profile contains 950 positions, heights, left and right widths, and cross-slope estimates. Uniform 100× model scaling gives an approximately 3.32 km playable loop with approximately 38 m vertical range. This is an interpretation of the game's model and is not survey-grade FIA geometry. Start location and driving direction were chosen from the model layout, not externally verified.

## Systems
- Player world-space steering, measured road boundaries, real road mesh height checks, and optional BVH-accelerated wall/guardrail ray checks.
- AI rivals with speed lookahead and lane reservation; variable-width road; eight checkpoint gates per lap.
- Clear, rain, and dynamic weather. Rain particles and wet grip. No change to the user's screen render resolution on Monaco.
- Automatic/manual transmission, reverse, existing cameras, minimap, qualifying/quick race and developer diagnostics.
- No pit requests, no automatic AI stops and no pit button. Fuel and damage persist until reset.
- Model and texture disposal when switching maps.
- Existing Singapore simulation regression now includes a separate Monaco pure-simulation regression. Browser validation and hosting the original model are required before merging.

## Attribution
"gt racing motor academy - monaco" by [amogusstrikesback2](https://sketchfab.com/amogusstrikesback2), [source](https://sketchfab.com/3d-models/gt-racing-motor-academy-monaco-be2b0fc454a74464975ce4504d5bbf43), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Model is uniformly scaled at runtime; a road and collision profile has been extracted for gameplay. The source model's original textures and geometry are retained.
