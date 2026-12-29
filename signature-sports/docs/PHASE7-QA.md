# Phase 7 independent locomotion QA

Frozen baseline exact release `af808535ee` preserved at `/tmp/phase7-baseline-af808535ee/sports`, original core/render runtime SHA list `/tmp/phase7-baseline-runtime.sha256`. Shared local vendor only. No production push. Controlled fixture results distinguish animation from live match; no fabricated video.

## Baseline controlled animation trace

Two 600-frame 60Hz sequences with same immutable supplied actor trajectory (18.8m travel): acceleration, steady run, 90-degree curve, controlled braking, standing, spin/Marseille, recovery. Actual deployed `movePose`, `actionPose`, `buildRig`; each frame asserts read-only game actor and finite rig joints. Baseline stable contact horizontal foot drift p95 Five9.30mm / Eleven4.64mm, max14.8/12.2mm, but 55/58 reanchors amid consecutive contact; max per-frame horizontal foot displacement 0.683/0.344m, yaw max0.233rad/frame. Rest blend ~0.000002 and step stops; skill yaw excursion5.96rad. This is a deterministic render fixture, not captured match. Raw `/tmp/phase7-baseline-pose.json`.

## Planned verification

1. Actual shared locomotion response at stats 70/80/85/90/95: monotonic and stepped acceleration/braking curve, no one-frame velocity teleport at thresholds; fixed dt variation; bounded run, stop, turn, higher acceleration improves reachable speed, intentional animation state transitions but smooth joints. Controlled core fixtures include ball-holder and off-ball where practical.
2. Actual movePose/rig after same deterministic trajectory: stable foot plant drift, reanchor count, root-relative joint continuity, pose preservation through skill and recovery, no NaN/teleport/motion collision; core actor and save state untouched. Compare baseline and final numerically, note constrained limb reach and legitimate airborne actions rather than enforcing impossible foot lock through them.
3. Full real game engine 100+100 match simulation, and longer 10+10 if movement core changes, realistic distribution, no invalid position/clock/score/save. Report actual sampled distributions, not invented video counts.
4. Actual final live game driver on local HTTP `/sports/`, same seed/input sequence against frozen baseline; normal Canvas and high shared Three r187, mobile landscape and desktop, camera side mapping unchanged. Capture reliable actual screen frames; no interpolated fake smooth gameplay if CDP capture drops.
5. Material/edge changes read-only and local, no new duplicated vendor/model. Verify no unrelated changes to Nine, no extra cost and no production push.

Final source freeze: 37743078ca.

## Final controlled core and animation evidence (37743078ca)

Independent `qa-phase7-locomotion` 6/6. Scalar stepped log response monotonic across 20–99, intentional jumps exactly at70/80/85/90/95, actual Five and Eleven gameplay step acceleration monotonic at these ratings, controlled holder and Eleven off-ball release brake to zero; bounded velocity change and root displacement, no overshoot, 30/60/120Hz trajectory agreement. Isolated test actors start apart from other players; not a full match or claimed real-world acceleration measurement. Shared core movementRatings/response used by actual drive, not detached calculation.

Identical 600-frame controlled pose trace both sports, actual new visual rig. Stable consecutive planted-contact frames increase Five165→909, Eleven134→874, contact reanchors drop55→35 and58→23. Stable-contact horizontal drift p95 both0mm (prior9.3/4.64mm), mean .026/.089mm, max9.65/13.51mm. Max per-frame horizontal foot displacement drops Five.683→.234m, Eleven.344→.238m. Yaw max .233rad/frame preserved, intentional spin excursion5.96rad; rest run blend near zero, gait phase unchanged at rest. Every one of 1,200 final frames has finite joints, `buildRig` identical on repeat call and actual gameplay actor unmodified. No literal guarantee of no motion collision in all real scenes; this is a controlled fixture covering travel/turn/skill and reach. Raw `/tmp/phase7-candidate-pose-final.json`; baseline prior section. Visual locomotion templates are procedural and not real mocap files.

## Independent full-match simulation

Final frozen movement engine `tools/phase7-simulation-qa.mjs`, 100+100 short and 10+10 longer completed **220/220**, no simulation failure. Actual engine, seeded bots, score/clock/rule/save/roster invariants; nearest center-pair counts are geometric—not pixel animation collision certification.

| metric | phase3/6 baseline | phase7 |
|---|---:|---:|
| Five 1 min ×4 mean points | 19.68 | 20.38 |
| Five true possession PPP | .85565 | .85774 |
| Five close pairs (<.35m) | 65/2,434,140 | 79/2,455,560 |
| Five 12 min ×4 mean pts | 216.2 | 206.5 (188–228) |
| Five regulation true PPP | 1.00605 | .95735 |
| Five regulation close pairs | 137/2,825,685 | 168/2,814,075 |
| Eleven 3 min ×2 goals mean | 3.89 | 3.89 |
| Eleven conversion | .27317 | .29604 |
| Eleven pass accuracy | .84596 | .84806 |
| Eleven close pairs | 222/17,746,386 |195/17,676,141 |
| Eleven 5 min ×2 goals mean (10 seeds) | 2.4 | 4.1 (0–10) |
| Eleven longer conversion | .22857 | .33607 |
| Eleven longer pass accuracy | .82706 | .82123 |

Long Eleven small sample balance drift is explicitly reported; no claim outcome distribution unchanged. Five longer remains in regulation point/PPP target. Raw `/tmp/phase7-independent-100.json` and `/tmp/phase7-independent-long10.json`. Physics agent separately repeated exact seeded engine and reported equivalent core findings; not additive independent 440-match claim.

## Actual final live practice, normal and high

Exact final `37743078ca`, same seeded genuine user-facing quick-practice mode and timed controls against exact phase6 `af808535ee`; actual driver input, core velocity and action trace, no state injection. Normal Canvas and high shared Three r187, both sports at mobile landscape844×390 **4/4 passed**, actual actor movement and fixed sideline camera in each, zero JS/capture errors. Normal final traces contained actual Five cross and Eleven Cruyff/kick; high final contained actual Five stepback/cross and Eleven Cruyff/knock-on; baseline normal contained stepback/cross and Cruyff/knock-on. Actual skill outcomes differ under changed physics and callback timing despite same seed/keys; not claimed frame-identical controlled gameplay. Controlled rig trace above isolates visual gait independently.

Actual Canvas `#stage.toDataURL` sampled after real RAF callbacks at target10Hz, original capture timestamps and current selected-player/action recorded. Baseline Five50/Eleven45 captures; final Five49/Eleven57, unique simulator state samples45/56. Final all106 observed ten-way blend vectors finite and normalized (rounding tolerance); actual Five modes idle, pivot, shuffle, jog, sprint, stop, cut, walk; Eleven also plant. Both raw reports `/tmp/phase7-{baseline,final}-canvas-motion/report.json` and per-sport source-frame JPEG/manifests. High `/tmp/phase7-final-high-motion/report.json` and raw PNGs. Actual high backend labels confirmed `three-r187`; this does not claim physical-device FPS.

Visual comparison MP4s (VFR) composed only from real original Canvas frames, holding last actually sampled frame until next timestamp, no fabricated poses or interpolated frames. Camera-only canvas omits separate DOM HUD; elapsed time/source frame labels explicit. Same key sequence, different real-time frame poses. Software capture timing median baseline116.6/133.3ms, final108.35/100.1ms; maximum gaps baseline1.933/1.267s, final1.583/.583s. This is a sparse sampling comparison with truthful gaps, not native 60 FPS. No audio added. `review-artifacts/phase7-motion-comparison/five-actual-motion-comparison.mp4` (8.12s, 87 composed timestamped frame holds, 981593 bytes), `eleven-actual-motion-comparison.mp4` (7.44s, 95, 1012571 bytes), matching actual-frame contact sheets; both visually inspected and ffprobe verified.

Actual graphics and physics source tests plus independent results above are not certification that no possible motion/body intersection remains. No main push. Real mobile device, physical gamepad, sustained 120Hz and all action-specific visual collision combinations remain unverified. High screenshots and actual normal movement evidence provided; renderer fallback branches were not retested for this locomotion patch.

## Full-suite follow-up: career narrative cap and postseason test provenance

Full-suite testing after initial 37743078ca uncovered Five lifetime narrative repetition of six (existing content invariant ≤5) and fixed seed23 of Eleven no longer naturally qualifying after changed motion results. Career event picker now filters narratives after five prior selections in the same career, while preserving current-season uniqueness, weights for eligible events and historical saves with older counts (>5 are retained but not selected again). When all narratives are exhausted or ineligible, existing `afterBlock` flow advances without forced event. New targeted unit verifies cap, no event when exhausted, historical counts unchanged. This is a narrative fix, not a goal/physics adjustment.

Original Eleven seed23 save/resume test retained for all non-postseason phases (actual complete career409 actions). Added independent natural qualifying seed1 (same FORM11 and policy RNG8, actual first playoff action90/pro3/20 wins 10 losses), checks playoff state plus clutch/playoff transitions survive clean JSON restore and `act` on the original/restored state produces exact same result through real postseason summary. Qualification logic and win probabilities untouched; no fabricated wins or manually edited career outcome. Save targeted suite 11/11 passed. Content 24-seed full regression ongoing at time of this note; independent repeat-cap unit passes. The locomotion videos and full-match results above were from freeze 37743078ca before this career-only change; actual physics/visual source unchanged by the narrative/test patch.

Targeted repair verification complete: original content suite **4/4 PASS**, 24 seeded full careers per sport (48 actual careers total), every event, moment and trait still observed and all 24 opening stories distinct for each sport. Maximum same-event count Five5, Eleven4. New cap-specific unit independently 1/1; save suite 11/11. Runtime after repair exact local build `6ff10b3888`; career-only change does not alter visual locomotion or match-step simulation from prior freeze. Raw `/tmp/phase7-content-fix.log`, `/tmp/phase7-save-fix.log`, `/tmp/phase7-playoff-seed.log`. No main push.
