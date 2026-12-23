# Twenty at Runa: official release + a small patch

Prod runs the official image with a few compiled server files replaced (`runa/Dockerfile`).
Upstream issue for the current patch: https://github.com/twentyhq/twenty/issues/33857.

## Rules

- At most 2-3 patches, server code only, no entities or migrations. `build.sh` enforces the last two.
- Anything that can be a Twenty app is a Twenty app.
- Branch `runa/vX.Y.Z` = tag `twenty/vX.Y.Z` + patch commits + this folder. Never branch from `main`.

## What CI checks on every push (`.github/workflows/runa-image.yaml`)

1. All server unit tests and the type check.
2. `build.sh`: our build equals the official one except for the patched files.
3. `smoke.sh` on an empty database: migrations, server, worker, frontend, and a real calendar import.
4. The same on a database created by the version now on prod (`runa/PROD_IMAGE`).
5. The official image without the patch. If it passes, CI says the patch can be dropped.

CI has no access to prod and does not deploy.

## Upgrade

1. New branch from the new tag, cherry-pick the patches and the `runa` commit, set `runa/VERSION`. Push.
2. CI green -> push the tag `runa-vX.Y.Z-1`. CI publishes `ghcr.io/runacapital/twenty:vX.Y.Z-runa1`.
3. Rehearse on a copy of the prod database: restore a fresh dump into a separate stack with sync
   and email switched off, start the new image, read the server log for upgrade warnings.
4. Prod: dump the database, copy the uploaded files, change the image tag of **both** server and worker.
5. Check sign-in, a calendar sync, the Granola import and the nightly Affinity sync. Update `runa/PROD_IMAGE`.

## Rollback

- Same Twenty version (runa1 -> official): change the tag back.
- Older Twenty version: restore the dump first, because migrations are not reversible.
