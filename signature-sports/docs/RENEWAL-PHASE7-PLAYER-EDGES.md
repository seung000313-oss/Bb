# Phase 7 player edge definition — geometry only

Changes in `app/play/gpu-world.mjs`, `mesh.mjs`, and `nine-three-adapter.mjs`:
- Continuous ring-chain limb surfaces use parallel transported cross sections and shared normal tangents across shoulder, elbow, knee, cuff, ankle; body positions and existing rig endpoints retained. No separate knee/elbow cap cylinders, no thick outline. Short and sleeve hems gently taper; shoulder root overlaps torso; hand/shoe have rounded end shape.
- Correct normal slope on tapered frusta, and derive torso normals from both longitudinal and circumferential tangents (not radial approximations alone). More rounded collar/top edge; cloth seams follow color rather than protruding thick edge.
- Separate roughness for cloth (0.88), skin (0.64), footwear (0.74), in shared Three; matching custom WebGL material branch. Fabric and skin color preserved, no additional assets.
- Canvas fallback limb replaces hard two-tone stripe with a soft cross-width gradient only when projected radius exceeds 2.8 px. Existing far CPU outline-free polygon remains.
- 6 circumference vertices far, 10 medium, 12 only >190 px projected athlete height. No changes to player data, world geometry outside player surfaces, motion/input/core, saves or production.

## Geometry diagnostics
The same buildRig output was evaluated before and after for both sports, 3 projected sizes ×5 idle/run/kick/reach/slide poses (30 paired cases). Zero nonfinite vertex components, zero degenerate triangles, max unit normal deviation 4.3e-8. Shared side-ring vertices have exactly equal normals across kit/skin material transition. `node --test tests/phase7-edge-geometry.test.mjs`: 2/2.

Per-player triangles at representative projection sizes (old → new, idle):
| sport | far | medium | actual close |
|---|---:|---:|---:|
| Five | 752→716 | 1304→1320 | 1304→1580 |
| Eleven | 752→740 | 1304→1360 | 1304→1628 |

## Actual high-render evidence
Local same seed=7 real game page, 1280x720, SwiftShader, shared Three r187, same live game state at time=0; native pause before screenshot. Before vs candidate use identical current pose source and old/new visual geometry/material modules only. A local-only diagnostic query tightens camera to nearest actual actor for the close profile; production camera not changed. No scene mock or generated art. All 8 before/after screenshot cases returned WebGL2/shared Three, zero page/console shader errors.

Normal actual high frame triangles: Five 26,730→28,190 (+5.46%); Eleven 29,504→30,456 (+3.22%). Close stress view: Five 28,578→31,338 (+9.66%), Eleven 33,604→39,112 (+16.39%). More expensive 12-segment mesh restricted to close player size. No hardware FPS claim (software rendering only; hardware/mobile measurement separate).

Visually inspected both actual side-profile captures. The predecessor shows pointed shoulders and separate knee/elbow caps with dark/sharp transitions; candidate removes detached cap ring silhouettes and retains smooth bent joints, subdued seams and same sport uniforms. Face likeness remains existing procedural low-poly. Browser evidence exact local paths: `/tmp/phase7-edge-render-before4/{five,eleven}-{full,profile}.png`, `/tmp/phase7-edge-render-afterfinal/{five,eleven}-{full,profile}.png`, metrics in each folder. These are QA capture locations, not deployed app URLs.
