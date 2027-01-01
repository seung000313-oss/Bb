# Eleven Phase 2: discipline, substitutions and goalkeepers

## Source & scope
- IFAB Law 3, players: https://www.theifab.com/laws/latest/the-players/ — minimum seven players, five substitutes in modern competition settings, three stoppage windows excluding interval. Game supports these limits through `substitute`; legacy pregame line editing kept separately.
- IFAB Law 12, 2025/26: https://www.theifab.com/laws/2025-26/fouls-and-misconduct/ — caution/send-off, advantage, deliberate return pass restrictions, goalkeeper hand-control eight-second rule.
- IFAB referee guidance: https://theifab.com/laws/latest/guidelines/other-advice/ — circumstances for allowing advantage.
- Ratings are game-derived estimates unless a stored four-stat override is present. No claim of official real-world reflex/catch/clear/build-up ratings, motion capture, or league disciplinary calibration.

## Implemented
- Contact fouls at the location; penalty inside the area. Careless, caution and direct red branches with deterministic RNG; second caution sends player off; fewer than seven means abandonment. Dismissed actors keep slot IDs for save/log consistency but are excluded from movement, collisions, marking, pass, offside, keeper sweep and control.
- When attacking side retains an open opportunity after non-severe contact (outside box), a short advantage period applies. Immediate possession loss recalls original free kick; first caution deferred to stoppage. Severe contacts/second caution are stopped immediately; no special DOGSO model.
- Keeper emergency reassignment on red: best active field-player four-attribute estimate; reflex/catch/clear lowered by 15 to reflect emergency role. Persists in the save. Penalty save target uses designated active keeper.
- `substitute(m,team,slot,row,pack,{halftime})` applies stateful eligibility (5 replacements, 3 windows, halftime free, no re-entry, no replacing sent-off player). Existing active row cannot be inserted again as substitution. Five-player history and window counters persist; malformed history rejected.
- `keeperRatings(r,gk)` creates reflex, catch, clear, buildUp independently from old ratings or per-identity GK overrides. Reflex influences reaction time and save probability; catch changes hold vs parry; clear changes punch velocity; buildUp changes pass reliability and direction error. Career lineup chooses keeper by four-attribute average; old outfield stats untouched.
- Own area only for hand control, deliberate aimed pass from team-mate is feet only, opponent touch clears restriction, release and rehandle restrictions, hand-roll and throw animation/action and ball trajectory, parry/punch, eight seconds gives opponent corner. Five-second visible timer follows handTime UI integration. Keeper hand contact is protected against a tackle; no keeper-only exception outside box.
- Manager attack/defense style moves line depth and supporting targets; fast/slow tempo changes movement and decision intervals for controlled side only.
- Remaining limits: no VAR or full DOGSO/severe advantage cases; backpass classification simplified to intended pass recipient, not arbitrary deflections or all restart types; penalty shootout doesn't model equalization of eligible players; substitution API only valid for saved stoppage/interval state (continuous live menu wiring is separate). No claim of full IFAB compliance.

## Verification
`node --test tests/eleven-phase2-rules.test.mjs tests/match.test.mjs`: 15/15 passed before latest consistency tightening; targeted 7/7 passed after.
`node tools/probe-eleven-phase2.mjs` ran 100 seeded complete games (3-minute halves), 2,290,621 simulation steps, 200 save-clean round trips. One scripted legal home substitution at halftime in each game; dismissed actor never owned ball. Goals and log counts matched.
- 344 goals (3.44/game), 1,268 shots, 27.13% conversion.
- 13,128 passes, 11,118 successful (84.69%).
- 110 fouls, 35 cautions, 1 red, 29 advantage decisions, 22 penalties.
- 266 keeper claims, 132 rolls, 132 throws; 100 halftime substitutions.
These simulation estimates are gameplay calibration, not measured league rates. Visual handheld play and referee event display need separate browser QA. The 100-run preceded the final opponent-touch ordering and emergency ratings consistency tighten; these are directly covered by focused tests.
