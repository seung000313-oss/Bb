# Eleven Phase 3 — contact geometry and set-piece rules

Candidate only; Phase 2 source and raw rosters retained. Law sources:
- [IFAB Law 12 (2025/26)](https://theifab.com/laws/2025-26/fouls-and-misconduct/) — intentional movement of the hand/arm toward the ball, unjustified enlargement of body silhouette, ordinary natural contact, penalty area restart and different DOGSO sanctions.
- [IFAB Law 13 (2025/26)](https://theifab.com/laws/2025-26/free-kicks/) — defenders 9.15 m, attackers 1 m from a wall of three or more defenders until kick.
- [IFAB Law 14](https://www.theifab.com/laws/latest/the-penalty-kick/) — keeper on goal line before penalty release.

## Arm contact

Core `contact.mjs` owns metric shoulder/elbow/wrist capsule coordinates, derived from height, movement direction, action and normalized animation time. The swept ball segment is tested against the capsule (0.11 m approximate ball radius); time/point and torso overlap determine first relevant contact. A natural or tucked/support arm can physically deflect a ball but triggers **no** foul. Deliberate `armBlock` and non-deliberate but unnatural `armSpread` actions expand the collision geometry; only actual arm contact triggers handball. Deterministic last-line emergency spread condition considers a rising shot, goalkeeper unable to save, defensive line position and player balance; no random handball probability. A deliberate reach can be explicitly requested with engine input `arm`, not tied to normal tackle. Existing human UI does not expose that alternate input.

The actual foul point determines the restart; penalty within own box, otherwise direct free kick. A goal-denying deliberate handball sends off; non-deliberate unnatural handball in own penalty area gives a caution in the narrow DOGSO model. Shot-on-target accounting is cancelled for actual blocked shot before restart; natural deflection reflects velocity and starts a loose-ball phase. It does not invent an arm infraction if only the torso is touched.

Limitations: approximate rigid collision capsules, not a full deforming arm mesh or pixel-level contact. Narrow DOGSO only; no VAR or all accidental immediately-before-goal permutations. Only full matches, not short career clutch scenes. Manually selected explicit reach is core-ready but not a user button. Visual synchronization depends on rendering the action and arm coordinates; verified rendering is separate from geometry tests.

## Set pieces

For direct free kicks at useful shooting range, deterministic nearest eligible defenders form a 2–4 player wall in a goal-directed arc exactly 9.15 m from the ball; 3+ imposes 1 m attacking clearance. Wall actors remain locked before release and through a short flight window, with tucked guard or synchronized jump animation state. No wall is created for indirect kicks, corner, penalty, kickoffs or distant kicks. The shot must actually intersect a swept vertical body capsule; legacy random body-block path is disabled for wall actors during that shot. Legal contact reflects flight and updates shot count. If the ball clears the wall, play continues normally.

Regular penalties and shootouts start keeper on exact goal line (0/105 m). The keeper cannot move forward while a regular penalty remains unplayed; non-kickers keep prior distance/area constraints. This supersedes previous fixture assuming 0.5 m inside the field. A scheduled wall is automatically arranged legally; no AI pre-kick encroachment/retake scenario, no all edge-case IFAB implementation.

## Tests
`node --test tests/eleven-phase3-contact.test.mjs tests/eleven-phase2-rules.test.mjs tests/renewal-physics.test.mjs`: 26/26. Tests include actual swept arm collision/miss, legal natural deflection, unnatural but non-deliberate penalty, legal wall distance/body collision and no illegal wall, keeper goal line and wall attacking clearance. Prior 34 phase2 focused tests passed on initial engine revision. The old test expecting keeper at 0.5 m off line now checks legal line rather than weakening the requirement.

Initial same-probe 100 matches: 341 goals / 1,266 shots = 26.94%, 3.41 goals/game, passes 11,317/13,367 = 84.66%; 2,289,309 simulation steps, 100 halftime substitutions and 200 save roundtrips. Final exact-code probe after clearance, penalty-line and wall-collision refinements follows below.

Final same-probe 100 matches: 340 goals / 1,261 shots = 26.963%, 3.40 goals/game, passes 11,325/13,361 = 84.762%; 104 fouls, 35 cautions, 24 advantages, 24 penalties; 246 keeper catches, 126 rolls, 116 throws. 2,288,854 steps, 100 halftime substitutions, 200 valid saved half roundtrips. Phase2's same probe baseline was 3.60 goals/game and 27.972% conversion; no global tuning changed. Final combined focused regression 58/58 passed. Independent QA uses separate seeds and event counts. Goalkeeper tactical selection remains Phase2's existing safe-passing/roll/throw behavior; no separate redesign claimed.
