# Phase 7 actual locomotion: Five + Eleven

## Gameplay implementation
Both game engines now call `core/locomotion.mjs` from their existing per-player `drive()` functions. Human control and AI use the same response function, and existing target velocity caps, boost caps and fatigue variables remain in their sport-specific code. The input vector target is not altered by ability: acceleration/deceleration toward it is. There is no new persisted player field, roster alteration, random-number call, or save schema change. An external WeakMap caches derived response coefficients only and invalidates on underlying field changes.

For rating `s` bounded to 20–99:

`response(s) = clamp(1 + .36 * ln((42+s)/122) + tier(s) - tier(80), .65, 1.28)`.

The cumulative tier increments at 70/80/85/90/95 are .040/.040/.045/.050/.055. The natural-log part is concave between thresholds; the five threshold jumps are intentional. Rating 80 is normalized to 1.00. Both straight acceleration and braking use this response. Balance changes braking and directional response continuously, and height/physical proxy changes inertia by a bounded small amount. The proxy is not a claim of measured body mass or actual biomechanics. A target reversal slows to zero before reversing; no vector teleport. Analytic integration toward a constant target includes the remaining frame at target velocity when reached. The normal game simulation is still fixed-step (60Hz); 30/120Hz experiments are bounded isolated fixtures, not an alternate live simulation mode.

Rating sources:
- Five: existing `speed` for acceleration; optional explicit acceleration/accel if present. Balance fallback `.55*handle+.25*defense+.20*rebound`; physical fallback `.60*rebound+.40*finish`.
- Eleven: explicit acceleration/accel if present, else `.80*speed+.20*dribble`; balance fallback `.65*dribble+.35*power`; physical fallback existing `power`. The current canonical six-stat football roster does not store the other three as independent verified fields; these are consistent derived gameplay ratings, not fabricated athlete ratings.
- Both: reference height 198/180 cm (Five/Eleven), inertia `clamp(1 + .045*(height-reference)/30 + .025*(physical-80)/30,.90,1.12)`; no weight in kg asserted.
- Eleven controlled off-ball stick release now brakes instead of falling through to AI seek. Intentional assist when the selected player is the receiver of an actual in-flight pass remains; fully automatic AI path (`inp=null`) is unchanged. Five's existing defensive assist remains intact.

## Reproducible measured response
120Hz helper simulation, constant target 5.2 m/s Five and 8 m/s Eleven, same balance=80, physical=80, standard heights. Launch starts from rest; stop starts at that target speed. `response` is common before inertia. Report exact analytic launch time; integration was separately checked at 30/60/120 steps/sec.

| rating | response | Five launch s | Five stopping m | Eleven launch s | Eleven stopping m |
|---:|---:|---:|---:|---:|---:|
|69|.886|.345|.898|.602|2.408|
|70|.929|.329|.856|.574|2.296|
|79|.957|.320|.831|.557|2.229|
|80|1.000|.306|.795|.533|2.133|
|84|1.012|.302|.786|.527|2.109|
|85|1.059|.289|.751|.503|2.014|
|89|1.071|.286|.743|.498|1.993|
|90|1.123|.272|.708|.475|1.899|
|94|1.134|.270|.701|.470|1.881|
|95|1.192|.257|.667|.448|1.790|

80→95 is approximately 19.2% greater response, 16.1% shorter launch and stopping distance at the identical target speed. In Five, speed rating also already affects the engine's max speed, so fixed-target tests deliberately isolate the new acceleration effect. Each tier changes measured initial velocity in both actual game control paths. A turning/braking test compares lower/higher balance, tests mass proxy, and verifies that a 180-degree reversal cannot jump instantaneously or exceed the target max.

## Baseline versus candidate (same seeds, unchanged simulation inputs)
`node tools/phase3-simulation-qa.mjs 100 five`, `100 eleven`, `10 five --longest` both before and after engine patch. Raw result JSON in [evidence/phase7-locomotion-qa.json](evidence/phase7-locomotion-qa.json). Simulation sample only, not a historical sports-stat certification.

| metric | before | after |
|---|---:|---:|
| Five short complete |100/100|100/100|
| Five short mean points / true PPP|19.68 / .856|20.38 / .858|
| Five short near center-pairs (<.35m)|65 / 2,434,140|79 / 2,455,560|
| Five 12min ×4 complete|10/10|10/10|
| Five regulation points / true PPP|216.2 / 1.006|206.5 / .957|
| Five regulation fouls per game|41.1|36.3|
| Five regulation near pairs|137 / 2,825,685|168 / 2,814,075|
| Eleven complete|100/100|100/100|
| Eleven mean goals|3.89|3.89|
| Eleven shots / game|14.24|13.14|
| Eleven conversion|.273|.296|
| Eleven pass completion|84.60%|84.81%|
| Eleven near pairs|222 / 17,746,386|195 / 17,676,141|

Regulation Five remains in prior calibration targets 180–240 points, 35–50 fouls, PPP .9–1.1. Short Five PPP remains below that regulation benchmark as previously. Eleven conversion rises slightly past the previous `.28` metric (fewer attempts, equal goals); no unrelated artificial shooting adjustment was made. Contact sampling is not a pixel-level animation collision test; separate graphics QA handles pose and visual contact. Measured CPU wall time varies with background runs; the response cache optimization is arithmetic-equivalent, not claimed as a measured mobile FPS improvement.

## Tests
`node --test tests/locomotion-phase7.test.mjs` **5/5**: logarithmic tiers/range, target launch/stop 30–120 Hz, turning/balance/inertia, actual both-game/control speed thresholds and Eleven on/off-ball release, isolated actual input launch at 30/60/120. Final mixed engine regression: **62/62**. The cache-only final version was repeated on the same Five 100 short seeds: all QA fields exactly match the recorded candidate data except elapsed wall time. No production push. Native handheld feel and full match FPS are separate QA tasks.
