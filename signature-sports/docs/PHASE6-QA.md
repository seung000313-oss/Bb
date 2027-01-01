# Phase 6 independent sideline broadcast QA

Scope: true sideline view, rather than zooming old overhead/endline angle. Actual live match, not detached render. Preserve phase 5 `5a90cf5687` baseline at `/tmp/phase6-baseline-5a90cf5687/sports` (existing shared vendor only); baseline physics hashes captured separately. No production push.

## Acceptance plan
- Both sports: fixed sideline yaw rotates long dimension onto horizontal screen; low broadcast elevation shows players in side-oriented perspective while ball remains visible. Verify with projected world-space point basis, not camera label only. Test desktop, landscape mobile, portrait with safe HUD area.
- Camera projection and inverse, including Five floor/pointer target conversion: known world ground point -> screen -> world; compare Three.js view/projection matrix NDC and custom GL/Canvas camera basis. Camera state unchanged on zero-dt redraw; no mutating sim/player positions. Ball/active framing and smooth pan bounds during shot/pass/transition.
- Keyboard and actual emulated touch: Up/Right screen-relative vectors correspond to correct world motion after yaw, no hidden 90-degree mismatch; Five both teams' local/world y inversion, Eleven world axis mapping, diagonals, cancellation releases. Use controlled math test and live browser evidence; distinguish AI-selected motion under defensive conditions.
- Actual real `/sports/` high shared Three r187 and Canvas normal in both sports; explicit missing shared vendor fallback custom WebGL2 and disabled WebGL Canvas; quality settings preserve game state while paused. No claim actual handset performance or native 120 Hz.
- Match phase 5 vs final actual images with same teams, seed and input sequence; projection differences clear; real-time sampled poses may differ. No invented video or interpolation to present false gameplay.

Source freeze: af808535ee; prior intermediate release 5954d4cbe1 is identified in comparisons.

## Controlled tests and source isolation

Final source `af808535ee`, combined controlled tests **20/20**: 7 independent new sideline projection/control tests, 6 prior camera damping tests adapted to the new deliberate side-axis convention, 7 input-agent tests. Across two sports and three aspect ratios, exact camera ground inverse verified 3,750 points; Three view/projection to camera screen-coordinate agreement 11,250 points/elevations. Actual driver `worldAim` maps screen-right to +world Y, screen-up to -world X, Five mirrors only local Y for attackTeam 1; both attacking-team cases and diagonal vectors checked. Zero-dt camera redraw unchanged, fixed yaw, bounded pan/zoom/tilt. Frozen phase5 `core` SHA-256 file manifest matches final phase6; all score/physics/sim tests from phase3 remain applicable, not newly repeated for the camera patch. Input agent additionally reports 4/4 actual source browser checks (keyboard/touch and pause release), actual physical gamepad and mobile device not tested.

## Actual final high Three browser

Exact build `af808535ee` two mobile landscape cases **2/2**. Five initial angle 20.85°, Eleven 15.00°, eye on +world X sideline, long axis projected strictly left/right (49.0 and 28.3 px/m), cross axis projected strictly vertically (18.0 and 7.4 px/m), nonzero actor movements 7.45m and 3.65m during action sequence. Both shared vendor module/core HTTP200, actual r187 backend, nonblank layer, no JS or shader errors. Paused quality changes preserve exact game state; resume real match. Final images and raw `/tmp/phase6-af808-final-high/` both sports. Visual inspection confirms lowered sideline angle, no false demo render.

Intermediate 5954d4cbe1 high shared and blocked-vendor custom backend passed 4/4; Eleven disabled-WebGL Canvas passed; Five disabled-WebGL harness reported phase-local t/turn equality despite actor movement. This intermediate case is not silently counted as pass; final normal Canvas tests separately verify actual moving scene. Final foreground/apron refinements do not change renderer selection logic, but final missing-vendor/no-WebGL branches are distinguished from the earlier tested build.

## Final actual Canvas normal

Exact build `af808535ee` **6/6** actual desktop 1280×720, landscape 844×390, portrait 390×844, both sports. Game state moves under real input, quality switches preserve paused score, clock, ball and actor positions, resumes actual play. No JS or shader errors; initial normal does not request Three. Five angles 20.45° desktop, 20.69° landscape, 25° portrait, Eleven 15° desktop/landscape, 23° portrait. Measured nonzero actor displacement during input sequence Five 5.97–8.98m, Eleven 9.51–10.06m. These are max actor displacements in the real scene, not all claimed player-controlled displacement. Actual sideline basis projection verified in every case. Raw `/tmp/phase6-af808-final-normal/results.json` and six screenshots. Final high + normal aggregate **8/8**. Portrait Five visually inspected: lowered angle, court, athlete models, scoreboard and pad within view.

## Actual comparison images / limitations

Earlier 5954d4cbe1 actual normal before/after comparison 4/4 at same seed7, same timed inputs. Baseline exactly 5a90cf5687; after 5954d4cbe1 Five20.81°/Eleven15°, both visibly sideways. Final af808535ee foreground/apron correction separately verified by fresh actual high/normal images above; paired images precede that small correction. `review-artifacts/phase6-side-pairs/{five,eleven}-landscape-pair.png`; report.json and raw images. Paired final af808 images not completed because root prioritized final verified results; no fabricated videos. Real hardware/physical gamepad and real 120Hz performance remain unverified. The final test bundle does not claim a full physical-device playthrough or anew 200 full simulated matches; no simulation code changed. Earlier no-WebGL Five harness time/turn issue is explicitly not a passing result; final exact normal Canvas confirms actual runtime independently. No production push.
