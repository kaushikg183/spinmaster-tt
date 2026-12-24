# SpinMaster TT safety update

Open **Club → Recent matches → Match history & backups**. Club viewers can read history and activity. Switch to your own data to make changes.

- Enter game scores in the original side order. An edit clears the old point sequence because it no longer describes the score. The app recalculates ratings and linked fixtures. To change a knockout winner, remove any dependent result first. Recovering a fixture requires the same participants and an unplayed slot.
- Reasons are shared with members. Activity keeps the latest 100 actions. Keep personal details out of reasons. The log is part of the editable club data.
- Export before changing devices. Save Android exports from the share sheet. The JSON contains the active roster, player statistics, match records, tournaments, recycle bin, deletion markers and activity. Firebase identities, access records, invites, settings and unfinished games are separate.
- Restore replaces the selected dataset, including synced results. Sync all owner devices and export first. Older clients can drop the new fields. Update them before editing. A single undo copy stays in the current device's app storage until the next restore or storage reset. A restore starts a new sync generation. Pending changes from older generations will be discarded.
- The existing cloud model has a 500-match sync limit and 40-tournament read limit. Edits and restores check those limits and reserve space below the Firestore document size limit. The recycle bin also consumes space.

## Release

Apply the changed files at the repository root, preserving the hidden .github directory. Keep the existing configuration files. The web build number is in index.html under spinmaster-build. Increase it and the service worker cache version on future releases. Existing installations need this first update manually before banners work.

The active GitHub workflow publishes a debug APK to the latest release on main or master pushes or manual runs. Android reads the workflow run number from the release title. The checked-in debug signing key is public. Anyone with the key can sign an update. For production, migrate to a private release key kept outside Git and update the Firebase signing fingerprints. A different key normally requires reinstalling, so export and verify data first.

## Checks

Run `python tests/safety.py` from the repository root with Python Playwright and Chromium installed. This uses local sample data and mocked release checks.

Before rolling out, try two real phones with a test account. Join through an invite, install the web app and APK, check offline startup, score a match, edit it, and verify both phones agree after syncing. Export to Files, restore, undo, and verify ratings. Check that a viewer cannot edit. Record device, OS, app version and any confusing steps.
