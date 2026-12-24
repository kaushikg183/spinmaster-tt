# Sport storage

Only table tennis is enabled. Its scoring, corrections and career calculations live in table-tennis.js. Account authentication and club membership stay shared. No new Firestore rules or data migration are required for table tennis.

| Data | Table tennis | Future sport |
| --- | --- | --- |
| Account | users/{uid} | users/{uid}/sports/{sport} |
| Club snapshot | clubs/{clubId} | clubs/{clubId}/sports/{sport} |
| Device | spinmaster_d_{namespace} | spinmaster_sport_{sport}_{namespace} |
| Recovery | sm_recovery_{namespace} | sm_recovery_sport_{sport}_{namespace} |

SportStore resolves these addresses. The bundled Firebase client uses TTStore for both reads and writes. Preserve those calls if replacing the bundle. Existing untagged data in the original locations is treated as table tennis. New snapshots, matches, tournaments and backup data carry the table-tennis tag. Player ratings belong to the enclosing snapshot. Mixed sports are rejected before merging or restoring.

Before enabling another sport, implement its own scoring module, bind its client to its own store and test Firestore permissions for the new paths. Rules on a parent document do not automatically grant subcollection access. Keep separate ratings and histories even when login IDs match.

The 1 MiB Firestore limit still applies to each document. Keep future event streams in individual match and event documents under the sport path, with only small summaries in the sport document. Splitting addresses alone does not provide unlimited history. Table tennis retains its existing sync limits.
