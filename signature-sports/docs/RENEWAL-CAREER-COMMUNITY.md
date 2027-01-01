# Five and Eleven: career newsroom and community

## Actual integration
- Both sports' existing career tabs now include **소식**, plus an entry on season conclusion. Newsroom has three sections: 이적 센터, 주요 소식, 커뮤니티. Native themed screen, compact feed/list, complete article/thread view and nested simulated replies, back-navigation scroll retention, 20 items per page (bounded DOM). Search supports arbitrary text, Unicode-normalized AND tokens across player/team/title/body/subject/author/comment/reply. Category, team, board (한줄톡 / 농구·축구포럼 / 응원방 / 농구·축구갤), post-type and 최신/추천/댓글 sorting. Search and browsing do not update the career save or advance time. Legacy careers and exports work with unchanged schema. The feed is deterministic for a saved state and generated/read locally, not posted or transmitted externally.
- Data generation reads existing `c.hist`, current seasonal results, simulated league/roster, actual recorded training, injury absence, event IDs, current event choice, first draft/contract, pending offers, actual transfer between saved seasons, awards, play-off, cumulative approximate milestones and asset/contract payment data. Past data not retained by existing save is **not reconstructed** as invented facts. No real person fabricated quotes, no sourced articles or community posts copied. Before professional debut the simulated current league rosters, per-position depth and calculated team strengths are browsing context, **not an invented schedule/standings**. Every real-world name is labeled game simulation, not actual news. All comments, aliases, reactions, view/recommend counts are synthetic; news bodies use game facts, and opinion/questions are distinguishable. Off-topic and unrelated emoji are harmless occasional fictional community conversation.
- 24 semantic topic families × 6 substantive angles = 144 angle templates; article and community formatting are separate. 9 subject categories, 4 community boards, 9 post-type filters, 120+ topic-specific comments plus generic tones and nested replies. A factual item generates one distinct article and one community post; nonfactual fan/chat generates three discussion entries only. Do not treat possible theoretical combinations as actual content counts. The prior sports games had no career newsroom/community, so an exact “100× vs previous” ratio is undefined; measurable counts below.

## Measured source coverage and tests
`node --test tests/career-community.test.mjs` **2/2**. Tests generate real simulated careers through normal `autoAction/act` and `autoRun`, validate topic variants, unique IDs/titles, save roundtrip, deterministic output, nested reply search and combined filters. Actual seed 13, day-zero full current league:

| sport | news | community | total | 8-seasons played total (unique titles) |
|---|---:|---:|---:|---:|
| Five |470|476|946|1094 (1094)|
| Eleven |630|636|1266|1380 (1380)|

Active-career checkpoint corpus (not merely template count): Five 23 actual observed topics, 264 distinct generated bodies, 386 distinct comment texts; Eleven 20 observed topics, 228 distinct generated bodies, 340 distinct comments. All 24 are implemented; topics not observed in these deterministic paths are conditional rather than invented. The new feed covers 9 categories in both mature samples. Rosters are core canonical careers, not legends from exhibition mode.

Browser route test: `python tools/career-community-browser-qa.py . <output> <chrome>`. Actual app start from hub, career creation, initial newsroom, real `autoRun` fixture to 8 completed seasons, search (name and no-match), team/board/topic selectors, pagination, article/comment detail, scroll/back navigation, market section, save/reload. Desktop 1280×800 and mobile-emulated portrait 390×844 and landscape 844×390 in both sports: **6/6** passed in first browser run, no page errors, exact career save equality before/after. Final layout recheck run stored alongside browser logs. Native handset not physically verified. CSS uses existing design tokens, no new external scripts/resources. App build succeeded.

## References used for information architecture only
- [야구나라 게시판 목록](https://www.yagoonara.com/community/list): list fields (title, author, date, views, recommendations), latest/popular/comments sorting and subject/team boards.
- [PIXEL KBO 팬 커뮤니티](https://pixels.im/services/kbo/): teams, match reaction and fan discussion separated into sections.
- [Unicode emoji chart](https://unicode.org/emoji/charts/emoji-list.html): standard Unicode emoji only; no third-party images or icons integrated.

## Source paths for integration
`core/career/community.mjs`, `app/screens/community.mjs`, `app/community.css`, `app/screens/home.mjs` (career tab), `app/screens/cards.mjs` (summary entry), `index.html` (CSS link), `tests/career-community.test.mjs`, `tools/career-community-browser-qa.py`, and this document. No save/schema update, no game mechanics changes, no production push.

## Final writing-quality refinement (supersedes initial body/comment measurements)
- 14 authored article structures (단신, 기록표, 분석노트, 시즌 요약, 구단 체크, 한눈에, Q&A, 관전 포인트, 타임라인, 데이터 읽기, 핵심 수치, 편집노트, 아카이브, 브리핑) and 16 community voices/structures (한줄 반응, 찬반 토론, 질문, 스탯 근거, 응원, 전술 토론, 정리, 신중론, 의견 비교, 댓글 유도, 관전 일기, 자료 공유, 리뷰, 후속 전망, 팬 질문, 짧은 유머). Structures are functions with genuinely different composition, not just prefix permutations. Articles do not always end with a question; commentary and derived/conditional quantities are kept separate from asserted game facts.
- 16 comment roles, topic-specific remarks, distinct fictional usernames, nested replies and an explicitly marked roughly 3% unrelated lightweight interjection (short harmless text or ordinary emoji). Persistent screen fictional badge makes redundant repeated real-world disclaimers unnecessary; roster and rankings refer to the in-game world and source metadata, pending offers still say not confirmed and derived figures retain limitations. No invented direct quotations or independent news sourcing.
- Topic/angle selection and fact IDs remain stable; filters/categories/source provenance are retained. Same seed13 data and publication volume. Actual published body/title uniqueness and observed topic-kind-format-angle recipe counts:

| sport / career state | published unique bodies / items | observed structural recipes | distinct top-level comment texts | unrelated remarks / comments |
|---|---:|---:|---:|---:|
| Five day0 |946/946|385|1252|124/4804 (2.58%)|
| Five 8 seasons |1094/1094|525|1545|170/5448 (3.12%)|
| Eleven day0 |1266/1266|383|1527|170/6406 (2.65%)|
| Eleven 8 seasons |1380/1380|567|1861|193/6956 (2.77%)|

Every one of 14 news forms, 16 community forms and 16 comment roles occurred in both day-zero samples. Earlier actual checkpoint corpus with one fact per topic: refined Five 264 generated variants, 251 distinct bodies, 819 distinct comment texts; Eleven 228 variants, 220 distinct bodies, 727 distinct comments. Some potential variants share a fact's concise body (they are not all simultaneously published). Actual published title uniqueness enforced by test (1094/1094 Five, 1380/1380 Eleven). Final `tests/career-community.test.mjs` **2/2 passed**, including measured unrelated rate, all authored forms represented, old save and search compatibility. This refinement only touched generator/tests/docs; earlier browser route verification remained on prior wording and parent is re-running the integrated build. No proof of an exact 100× historical ratio because original feature had no baseline content corpus.
