# Sport storage and multi-sport beta

SpinMaster TT remains the original live product: all table-tennis rules, career calculations, authentication, club data, rankings, tournaments and publishing are unchanged. The new tennis, volleyball and cricket workspaces are accessed from the four-sport switcher and are **local-only** in this beta. Opening a sport inside the TT app keeps the existing active TT match and its clock open.

## New sport scoreboards

- **Tennis:** standard 0, 15, 30, 40 game scoring; repeated deuce/advantage; best-of-three or five sets; 7-point win-by-two tie-break at 6–6; serving side alternates through games and tie-breaks. Doubles uses team-side scoring; individual doubles service order and competition-specific deciding-set tie-break rules are not tracked.
- **Volleyball:** rally-point scoring, standard 25-point sets or optional local 21-point sets, best-of-three or five, deciding set 15, two-point winning margin, serving side and rotation after side-outs, two timeouts per set. A deciding-set toss correction is available. No individual player lineups or substitutions yet.
- **Cricket:** team-based limited-overs matches (1/2/3/5/6/8/10/15/20/30/50 overs), configurable wickets, two innings, run totals, wickets, legal balls, one-run wide/no-ball extras, chase target and result. Runs/wickets, overs, run rates and extras are displayed. This simplified team scorer does not track individual batters/bowlers, compound extras/run-outs, DLS or super overs.
- Each sport includes its own setup, score cards and controls, undo across game/set/innings boundaries, autosave/resume, event history, completed scorecards, local roster and win/loss/tie standings, and a JSON export. These standings are **not TT ELO ratings**.

Rule references: [ITF Rules of Tennis](https://www.itftennis.com/media/7221/2024-rules-of-tennis-english.pdf), [FIVB volleyball rules](https://www.fivb.com/volleyball/the-game/official-volleyball-rules/), [MCC Laws of Cricket](https://www.lords.org/mcc/the-laws-of-cricket).

## Storage and migration

The new sport workspaces use a separate `SportStore(sport).prefix + 'local_matches_v1'` key, with version and sport tags. They replay action logs to resume or undo. Match results are saved automatically when complete; undoing the final action removes that provisional result until the match ends again. Roster and standings data are scoped to the sport. Storage failure or another browser window's write is surfaced instead of silently replacing saved data.

| Data | Table tennis (unchanged) | New sport beta |
| --- | --- | --- |
| Account | users/{uid} | Not used by the new scorer |
| Club snapshot | clubs/{clubId} | Not used by the new scorer |
| Device | spinmaster_d_{namespace} | spinmaster_sport_{sport}_local_matches_v1 |
| Recovery | sm_recovery_{namespace} | Local match log and manual JSON export |

No new Firestore rules, cloud reads/writes or migration are introduced. Existing untagged data in the original locations is treated as table tennis. The bundled Firebase client still uses TTStore for both reads and writes. Preserve those calls if replacing the bundle. Mixed sports are rejected in the TT store before merging or restoring.

For later account/club sync, implement dedicated `users/{uid}/sports/{sport}` and `clubs/{clubId}/sports/{sport}` endpoints, test ownership/membership permissions against the Firestore emulator first, and keep separate ratings/histories even when login IDs match. Rules on a parent document do not automatically grant subcollection access. The 1 MiB Firestore limit applies to each document; prefer separate match/event records. Do not activate cloud sync until the rules and data migration plan are reviewed.

## Test locally

Run a static server: `python -m http.server 8080`, then open `http://localhost:8080/`. The browser workspace is part of the same origin; navigating within it retains the TT match in memory. To open a scorer directly, use `sports-hub.html?sport=tennis`, `volleyball` or `cricket`. For Android the existing APK workflow packages the new page, styles and three engines without changing the application ID or signing configuration.

- `node --test sports/*.test.mjs` (scoring cases)
- `python tests/multisport.py` (Playwright + Chromium; set CHROME_BIN if needed)
- `python tests/multisport-offline.py` (offline PWA, Playwright + Chromium)
- Existing TT regression: `node tests/results.js`; `python tests/step5.py`; `python tests/safety.py`; `python tests/matchday.py`.
