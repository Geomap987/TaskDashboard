# Railway Deployment

Family Board runs as one Docker service with one local SQLite file. The
deployment must have exactly one replica and one persistent volume mounted at
`/data`. Do not point two containers at the same SQLite file.

## First deployment

1. Push the repository to GitHub and create a Railway project from that
   repository. Railway detects the root `Dockerfile`; `railway.json` also pins
   the Dockerfile builder, `/api/health` deployment check, and restart policy.
2. Attach one persistent volume to the service and set its mount path to
   `/data` before the first successful start.
3. In **Settings > Networking**, generate a Railway domain. Railway terminates
   HTTPS for that domain.
4. Add these service variables in Railway. Enter the access code in Railway,
   never in the repository, image, build arguments, or deployment logs.

   | Variable | Required value |
   | --- | --- |
   | `APP_ORIGIN` | The exact generated HTTPS origin, such as `https://your-domain.up.railway.app` |
   | `DATABASE_PATH` | `/data/family-board.sqlite` |
   | `INITIAL_ACCESS_CODE` | A case-sensitive secret containing 12 to 128 Unicode code points; needed only for a database with no stored access-code hash |
   | `LOG_LEVEL` | Optional; `info` is the default |

   Do not set `PORT`; Railway supplies it. The image already sets
   `NODE_ENV=production` and `HOST=0.0.0.0`.
5. In **Settings > Deploy**, keep exactly one replica in one region, disable
   **Serverless**, and set runtime resource limits. A starting point for this
   small app is 0.5 vCPU and 512 MB of memory; increase those limits if metrics
   show pressure.
6. Deploy and wait for `/api/health` to pass. Open the generated domain and
   sign in. Startup applies committed migrations, seeds a new database once,
   initializes the access-code hash, validates database integrity, and only
   then begins accepting traffic.
7. After the first successful sign-in, remove `INITIAL_ACCESS_CODE` from the
   service variables and redeploy. Existing databases no longer need it. A
   genuinely empty replacement volume will then fail closed instead of being
   initialized with an old secret.
8. In the service **Backups** tab, enable at least daily and weekly volume
   backups. Create a manual backup before a risky maintenance operation.

Railway configuration stored in the dashboard is still required for the
volume, domain, variables, one-replica setting, Serverless setting, resource
limits, and backup schedule. Those settings cannot be safely inferred from a
repository intended for more than one Railway project.

## Access-code rotation and recovery

Install and authenticate the Railway CLI, link it to the project, then open an
authenticated deployment shell:

```sh
railway ssh
cd /app/backend
npm run access-code:rotate:prod
```

The command prompts for the current and new codes without echoing them. It does
not accept codes as command-line arguments, and a successful rotation deletes
all existing sessions.

If the current code is lost, use the deliberately separate recovery command:

```sh
railway ssh
cd /app/backend
npm run access-code:recover:prod
```

Recovery requires a typed confirmation, prompts for the replacement code, and
also invalidates every session. Railway account access to the deployment shell
is therefore administrative access and should be protected with strong account
security.

## Backups

Railway volume snapshots are the primary recovery method. The **Backups** tab
supports manual snapshots and daily, weekly, and monthly schedules. Keep a
second, downloadable backup when the data matters enough that one provider copy
is insufficient.

To create a consistent SQLite backup while the app is running, use the supplied
online-backup command. Do not download or copy only the live
`family-board.sqlite` file while WAL mode is active.

```sh
railway ssh -- npm run db:backup:prod
```

The command writes a timestamped, integrity-checked file under
`/data/backups`. Note the reported filename, then download it from the volume;
the volume CLI paths are relative to `/data`:

```sh
railway volume files download /backups/family-board-<timestamp>.sqlite ./family-board-backup.sqlite
npm --prefix backend run db:verify -- ./family-board-backup.sqlite
```

The backup contains family tasks, the access-code hash, and any sessions that
existed at snapshot time. Store it as sensitive data and never commit it.

## Restore

For a Railway snapshot, open the service **Backups** tab, choose the dated
snapshot, select **Restore**, review the staged replacement volume, and deploy.
Railway retains the previously mounted volume for rollback. After the restored
service starts, rotate or recover the access code immediately so sessions from
the snapshot cannot remain valid.

For an off-provider `.sqlite` backup:

1. Run `npm --prefix backend run db:verify -- <local-backup-path>` locally.
2. Upload it under a new name instead of overwriting the live database:

   ```sh
   railway volume files upload ./family-board-backup.sqlite /restores/family-board-restored.sqlite
   ```

3. Change `DATABASE_PATH` in Railway to
   `/data/restores/family-board-restored.sqlite` and deploy.
4. Confirm health and board contents, then rotate or recover the access code to
   invalidate restored sessions. The previous database file remains available
   for rollback.

The server safely applies any newer committed migrations and performs startup
integrity validation before it serves a restored database. Test the restore
procedure periodically rather than relying only on the presence of backup
files.

## Availability and scaling limits

A volume-backed deployment or restart can cause a brief interruption. Browsers
reconnect the live-update stream and reload the authoritative board afterward.
Do not enable multiple replicas, multi-region scaling, or Serverless sleeping:
the application uses one local SQLite writer and an in-process SSE broadcaster.

If the app later needs multiple backend instances or a host without durable
local storage, migrate the database and concurrency strategy to PostgreSQL.
Do not share this SQLite file over a network filesystem.

Railway references:

- [Dockerfile deployments](https://docs.railway.com/builds/dockerfiles)
- [Configuration as code](https://docs.railway.com/config-as-code/reference)
- [Volumes](https://docs.railway.com/volumes)
- [Volume backups](https://docs.railway.com/volumes/backups)
- [Health checks](https://docs.railway.com/deployments/healthchecks)
- [Serverless behavior](https://docs.railway.com/deployments/serverless)
- [Railway SSH](https://docs.railway.com/cli/ssh)
