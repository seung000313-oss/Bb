# Phase 4 independent renderer QA

Scope: actual browser renderer bridge using Signature Nine's preexisting Three.js distribution. Do not equate sharing the vendor/runtime with reusing Nine's baseball scene/model/animation assets. No production push. Previous verified phase 3 engine results remain applicable only when the game core is byte-identical.

## Baseline

Exact phase 3 release `5b750b5776`, served from repository root `/sports/` via local HTTP. Actual seed 7 and same keyboard input sequence. High quality force-keep diagnostic with software SwiftShader (not physical GPU/device). Five/Eleven desktop 1280×720 and mobile emulated landscape 844×390: 4/4 all rendered custom WebGL2, nonblank (central image quantized bins 414–1494), moved real actors, paused low/normal/high switches without changing clock, score, positions, ball, turn. Target 120 FPS persisted, not measured physical 120 Hz. No JS errors or network requests outside local origin.

## Source isolation

Final frozen comparison of phase 3 and phase 4 root excluding `signature-sports` and `sports`: 534/534 files SHA-256 identical. `signature-sports/core` and `engine/` byte-identical. Final shared vendor is referenced rather than copied into sports. Both repository engine vendor entries (29 directories/files) and model entries (19 directories/files) remain identical; no sports VRM or `three.module.js` duplicate. Source runtime changes are solely `app/play/gpu-world.mjs` and new `app/play/nine-three-adapter.mjs`; release changes also include build marker in `index.html` and cache manifest `sw.js`. Core, data, assets and all simulation logic unchanged, so phase 3 final 100+100 and long samples remain applicable, not claimed newly rerun.

## Planned candidate cases

1. Actual `/sports/` runtime: 4 high desktop/mobile cases, require `data-renderer=webgl2`, `data-render-backend=three-r187`, `data-three-revision=187`, actual initial shared vendor module/core HTTP 200 before explicit revision verification. Layer screenshots and state movement.
2. Block existing `/engine/vendor/three.module.js` and core requests; actual high scene must render custom WebGL2 fallback for both sports; no game state reset.
3. Start Chromium with WebGL disabled: high Canvas fallback, real gameplay and no errors.
4. Initial normal and low quality: Canvas; no shared vendor loading before high switch.
5. Pause and switch graphics quality and target FPS: exact equality of game clock, turn, score, position and ball state, resume actual simulation. Same seed/input sequence screenshots compared to phase 3, software render timings may yield different sampled pose.
6. All browser requests restricted to loopback origin; no network/credential data accessed.

## Final candidate result: fba6190af9

**14/14 cases passed**; build fba6190af9 in every case. Actual shared Three r187 (2 sports × desktop/mobile high) 4/4; blocked vendor custom WebGL2 fallback 2/2; WebGL disabled Canvas2D fallback 2/2; initial normal/low lazy-load 4/4; ordinary adaptive high 2/2. Zero uncaught JS errors, zero shader errors; expected resource errors under deliberate vendor blocking and context disabled. All quality toggles preserve exact paused game state and actual input resumes simulation. No duplicate live3d layer. Successful initial HTTP 200 for both shared module and core in all high cases. All images nonblank. No external requests. 120 FPS target persists; real mobile and native 120 Hz unverified.

Software SwiftShader rendering performance is a limitation, **not a verified real-time target**. Actual high candidate last-30 RAF intervals (median / p95 ms): Five PC 300.05 /566.7, Five mobile 91.6/166.6, Eleven PC 16.7/350, Eleven mobile 58.3/116.7. Baseline custom GPU was respectively 50/133.3, 50/100, 66.7/133.4, 33.3/66.7. Shared Three is heavier in software. These are callback intervals, not GPU profiling; normal/low mobile generally 16.7 ms median. Adaptive high stayed Three in these short tests while reducing resolution scale; sustained real device throttling remains unverified. Existing explicit missing-vendor and disabled-WebGL fallback independently validated.

Raw reports `/tmp/phase4-baseline-render/results.json` and `/tmp/phase4-final-render/results.json`, screenshots in those directories. Actual before/after same seed/input sequence comparison images `review-artifacts/phase4-renderer-comparison/`, both sports desktop and mobile. Software timings cause different pose/camera samples; no claim of pixel-identical instant or real device benchmark. No production push.
