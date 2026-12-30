# Reviewed Lab releases

This repository supplies one complete runtime image for its own application.
The host operator owns isolation, budgets, secrets, data mounts and release admission.
Application repository files are never downloaded and executed as root on the host.

## Build and publication

`server.yml` checks the server, builds and checks the web bundle, and builds a native
Linux ARM64 image containing `server/src`, `server/data`, `server/package.json`, `shared`
(the proof rule and genesis the server imports, at `/shared`) and `web/dist`. A credential-free container with no external network must serve both
`/api/health` and every built static asset, compared with independent SHA-256 values
from the checked web build. The checked image is saved with its
image ID and checksums. Publication loads that same archive; it never rebuilds it.

A successful push run on `master` publishes
`ghcr.io/mirksen/proofofwork-lab:<full revision>` and the immutable artifact
`lab-release-<run_id>-<run_attempt>/release.json`. The image has an OCI revision label;
the declaration binds its repository digest, full revision, complete retained app+tunnel allocation,
ARM64 platform, data version and exact successful workflow run
<!-- describes .github/workflows/server.yml publish d9bb5c43 -->. PRs only check and
produce the short-lived checked-image artifact; they do not publish a release.
The package is intended for public anonymous pulls, matching this public source
repository. Confirm package visibility and anonymous digest access before admission.

Local checks (Node 24):

```sh
npm --prefix server test
npm --prefix web ci
npm --prefix web run check
python3 -m unittest discover -s deploy/lab/proofofwork/test -p test_release.py -v
docker build --build-arg SOURCE_REVISION="$(git rev-parse HEAD)" -t proofofwork-lab:checked -f deploy/lab/proofofwork/Dockerfile .
bash deploy/lab/proofofwork/test/image-check.sh proofofwork-lab:checked
```

## Operator admission and updates

A merge produces a candidate artifact <!-- describes .github/workflows/server.yml publish d9bb5c43 -->.
The installed host operator independently
verifies the exact successful `server.yml` push run on `master`, its revision and
artifact bytes. An operator-protected receipt is required for admission or update.
Neither a mutable image tag nor a green unrelated workflow authorizes a release.
No GitHub job receives host SSH access, tunnel tokens or application secrets.

The host's `hausbot-lab` interface accepts a reviewed release ID and an environment
identity consisting of project, purpose and run. The operator generates container
configuration; this repository supplies no executable host deploy script or Compose
file. Each environment has its own network, bounded data filesystem, expiry and
root-protected `app.env`, plus a separate `tunnel.env` only when public ingress is
explicitly admitted. Example values are in `proofofwork/*.env.example`.

Stop the previous pull-deploy timer and let an already running deployment finish
before merging the removal of that legacy interface. The healthy old container may
remain available while the checked image is published. Cut over only after the
operator, verified artifact, capacity, consistent backup and recovery path are ready.
A repository merge is not proof of host admission or live installation.

For subsequent releases, pass the verified declaration to the operator and run its
controlled update. There is no application-owned root timer. The operator closes
public ingress before the candidate writes, checks health, and restores the prior
code/data pair if that candidate fails before ingress opens. After public writes,
a code rollback does not imply that older code understands newer data.

## Data version 1

State is SQLite at `/data/leaderboard.sqlite`, using WAL and a bounded filesystem.
The image contains name moderation lists in `/app/data`; it contains no database,
secrets, host paths or runtime environment files. `ALLOWED_ORIGINS` allows the
intended browser origins; outgoing HTTPS to `mempool.space` supplies public round
data. The server needs no secret.

The server creates `blocks` and its indexes if absent: one row per name and round with
that round's best block and a count, 20,000 rows and 36 MiB <!-- = server/src/leaderboard.js: MAX_DATABASE_BYTES = # * 2 ** 20 --> at most, and `counted`: the
hashes of the last 20,000 counted blocks, so that a repeat counts once (ADR 0003). The previous `proofs` and `shares`
tables are preserved but not read, so older code still starts on this data. Admission must preserve the original
SQLite files under a writer stop; an empty leaderboard is not a backup. A snapshot
captures the whole filesystem after every writer stops and the filesystem unmounts.
Transfer the immutable release, snapshot, data-version receipt and hashes. Restore
into a stopped bounded target, verify integrity and retained data, then move ingress.
A version number alone does not prove downgrade compatibility: restores require the
same immutable release; a future schema change needs a new reviewed data contract.

## Moderation

With an admitted environment, the operator may execute the image's admin command
inside that environment's app container (`node src/admin.js hide <name>`, `unhide`,
or `list-hidden`). This updates that environment's SQLite data, not another stack.
Do not edit the read-only image or restore an old database while public writers run.

## Requests about stored data

The privacy page grants everyone access to what is stored about them, and its deletion. The key is
the miner name. Run these in the same container as the moderation commands:

1. `node src/admin.js show <name>` prints every row under exactly this spelling as JSON, also for a
   hidden name and from the unread tables, and lists other spellings that are stored. The public
   profile is no substitute: it ends after 200 rounds <!-- = server/src/leaderboard.js: MINER_ROUNDS = # --> and is closed for hidden names.
2. `node src/admin.js delete <name>` deletes these rows and overwrites them in the database files.
   The running server answers without them at once. Exit status 1 means that something is left:
   read the message and run the command again. The hashes in `counted` stay; they hold no name and
   keep a block that is sent again from bringing the name back.
3. On the host, take a snapshot, run `fstrim` on the environment's data mount, then take a second
   snapshot. The rows were also in the write-ahead log, and its freed blocks keep them readable in
   the raw disk image that a snapshot copies. `fstrim` empties free blocks, but not those reserved
   for the files the running server holds open; the first snapshot unmounts the image and releases
   them. Each one interrupts the API for about 15 seconds. Host backups and copies of the log hold
   the rows until they expire.
4. Tell the person that their browser goes on mining under this name until they choose another one
   or clear the data of the site.

Restoring a copy from before the request brings the rows back. Keep the request until the last such
copy is gone, and delete again before ingress opens. Names are not accounts: anyone can ask for any
name, so the operator decides whether a request is plausible.

### Image storage measurement

Release publication and admission require the local Docker containerd image store.
The declaration counts retained compressed content, unpacked ARM64 snapshots and
available attestation content. Older `docker image inspect` versions report only
packed bytes in `Size`; the bounded local Engine API query requests manifest
summaries explicitly and rejects missing or incomplete allocation metadata. The
existing 384 MiB <!-- = deploy/lab/proofofwork/make-release.py: MAX_IMAGE_BYTES = # * 1024**2 --> combined app/tunnel ceiling remains unchanged. PR CI checks the
same measurement on the actual built image before publication can be reached.

The publisher upgrades only its fresh hosted Docker daemon when it is older than
28.2.2, using the runner’s existing Microsoft `moby-engine`/`moby-cli` packages
(`28.2.2-ubuntu24.04u1`). No Docker CE repository is added. Docker28.0.4
incorrectly tags every child manifest during a containerd
push (upstream [moby/moby#49949](https://github.com/moby/moby/pull/49949)), which
left the first release tag pointing at an attestation after a failed push. The
checked archive, image/index ID and attestations remain unchanged. A subsequent
anonymous registry pull must return that exact checked ID before a release
declaration can be published. This does not reconfigure any pool or application host.

## Monitoring

Keep the public health endpoint lightweight for process supervision. Every 30 seconds the
server writes one private JSON log line with event `leaderboard_storage`. Monitor the time
since `lastRefreshMs` (the last full round-window refresh, even at unchanged height),
`hasRound`, database readability and available bytes on the SQLite volume. Missing reports,
unknown free space and a missing first refresh require attention. A readable database can
still fail a write. Alert separately on SQLite errors and POST /api/shares 5xx. Count a
successful submission only for POST /api/shares 200. Break down the request lines by
route, status and duration, keeping 429 separate. A failed submission must never be replayed
by monitoring.

The Public site monitor workflow checks startup and public reads every ten minutes.
It uses a fresh English step-by-step session, disables analytics, intercepts the external
hosts, and tests button actionability without clicking. A separate GET-only client checks
the API and CORS. A second read after 30 seconds tolerates brief asset propagation.
Watch the workflow's last completed run independently, since schedules can be delayed.
With web dependencies and Chrome installed, run `node --test deploy/monitor/check-site.test.mjs`
for isolated checks or `node deploy/monitor/check-site.mjs` for the public read-only probe.
