# Club scoring and review

Open Club → Recent matches → Match history & backups.

1. On the owner's account, choose Club scorers and promote a connected member. The same screen revokes access.
2. On the referee's phone, open the club view and select Score a match. Choose the players, game format and target. Tap A or B for each rally, or enter finished games. Only a completed match is submitted. Keep the screen open until submission. This supports ranked singles and doubles outside tournament brackets.
3. Keep the owner's app online to process the inbox. A sent result waits in Firestore until the owner syncs. Revoked scorers, stale backups, invalid totals and unknown players are rejected. Review Activity to check acceptance.
4. Each participant can confirm or dispute the result from the same history view. A dispute requires a public reason. Once processed, it removes that result's ELO effect and recalculates later ratings. Match statistics and tournament progression remain until the owner corrects or deletes the match. Pending confirmations alone do not freeze ELO. Players without linked accounts cannot confirm.
5. The owner can edit, delete or uphold a disputed result with a reason. Players must review the new revision again. Activity records the last 100 changes.

## Deployment

The resultInbox rules in inbox.rules are a fragment for the existing database documents scope. Keep existing permissions for owner-only member writes, personal data, invites and club publishing. Check for overlapping grants before deploying. Never enable broad member writes. Update all owner devices before use because previous versions do not retain review fields.

Run node tests/results.js and python tests/safety.py. For tests/inbox.py start the Firestore emulator for demo-tt on 127.0.0.1 port 8499 with the rules loaded. The test writes only to localhost. Browser tests use mocked network submissions. Real account and phone checks are still needed.
