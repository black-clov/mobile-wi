# Railway – QA staging

A staging backend for the AI QA agent (mqa) and its Android APK. Demo data only (the seed): never real
personal data, never production. Production stays on Clever Cloud (`infra/clever-cloud`).

## Services (Railway project `wirky-connect-qa`)

| Service    | Source                                                          | Public domain |
| ---------- | --------------------------------------------------------------- | ------------- |
| `Postgres` | Railway PostgreSQL                                              | no            |
| `Redis`    | Railway Redis                                                   | no            |
| bucket     | Railway bucket `wirky-connect-qa` (S3-compatible, region `ams`) | –             |
| `api`      | this repo, `Dockerfile.railway`                                 | yes           |
| `worker`   | this repo, same image, `WIRKY_PROCESS=worker`                   | no            |

Deploy from the repository root (nothing needs to be pushed): `railway up --service api` and
`railway up --service worker`. `RAILWAY_DOCKERFILE_PATH=Dockerfile.railway` on both services: the Dockerfile
sits at the root because uploads from Windows do not find one in a sub-folder.

No email service: the free plan allows no more services, so invitations and password-reset emails are not
sent on this staging (SMTP points to an absent `mailpit.railway.internal`; the worker logs the failures).

## Variables

`api` and `worker` (the worker also has `WIRKY_PROCESS=worker`):

```
NODE_ENV=production
RAILWAY_DOCKERFILE_PATH=Dockerfile.railway
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
S3_ENDPOINT / S3_REGION / S3_BUCKET / S3_ACCESS_KEY / S3_SECRET_KEY   ← `railway bucket credentials --json`
S3_FORCE_PATH_STYLE=false        # Railway buckets use virtual-host style
JWT_ACCESS_SECRET=<random, 32+ chars>
JWT_REFRESH_SECRET=<random, 32+ chars>
ENCRYPTION_KEY=<32 random bytes, base64>
EMAIL_PROVIDER=smtp
SMTP_HOST=mailpit.railway.internal
SMTP_PORT=1025
EMAIL_FROM=WIRKY Connect <no-reply@wirky.test>
API_PUBLIC_URL=https://${{api.RAILWAY_PUBLIC_DOMAIN}}
APP_PUBLIC_URL=https://${{api.RAILWAY_PUBLIC_DOMAIN}}
ADMIN_PUBLIC_URL=https://${{api.RAILWAY_PUBLIC_DOMAIN}}
DEFAULT_TIMEZONE=Africa/Casablanca
AUTH_RATE_LIMIT_PER_MIN=60
BULL_BOARD_PASSWORD=<random>
```

Random values: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
`AUTH_RATE_LIMIT_PER_MIN=60`: the QA agent signs in many times a minute; keep 10 anywhere else.
No `CLAMAV_HOST`: uploads are not virus-scanned on this staging (logged as a warning).

## Demo data (seed)

The seed **wipes the database** and loads the demo data. Run it inside the `api` container, after the first deploy
and before each QA round (tests add data). Postgres stays private: no public port is opened.

```bash
# once: a key for Railway SSH (here ~/.ssh/railway_wirky, registered as railway-wirky-qa)
ssh-keygen -t ed25519 -N "" -C railway-wirky-qa -f ~/.ssh/railway_wirky
railway ssh keys add --key railway-wirky-qa --name railway-wirky-qa
# the user and host come from: railway ssh config --service api --dry-run
ssh -i ~/.ssh/railway_wirky <service user>@ssh.railway.com   "cd /app && NODE_ENV=development pnpm --filter @wirky/api exec tsx prisma/seed.ts"
```

`NODE_ENV=development` because the seed refuses `production` on purpose.

## Android APK for this backend

```powershell
cd apps/mobile
$env:EXPO_PUBLIC_API_URL = 'https://<api public domain>'
$env:EXPO_NO_METRO_WORKSPACE_ROOT = '1'   # monorepo: bundle from the app folder
npx expo prebuild --platform android --clean
cd android; ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
# → android/app/build/outputs/apk/release/app-release.apk
```

Raise `expo.version` and `expo.android.versionCode` in `apps/mobile/app.json` before each APK sent to QA.

### Windows: "Cannot snapshot … not a regular file"

On this machine some files in `node_modules` are Windows cloud placeholders (reparse tag `0x9000201A`), which
Gradle refuses to read. After a fresh `pnpm install`, rewrite them as plain files before building:

```powershell
$root = 'node_modules'; $pkgs = @()
foreach ($d in Get-ChildItem $root -Directory) { if ($d.Name.StartsWith('@')) { $pkgs += Get-ChildItem $d.FullName -Directory } else { $pkgs += $d } }
$pkgs | Where-Object { (Test-Path "$($_.FullName)\android") -or (Get-ChildItem $_.FullName -Directory -Filter '*gradle*') -or $_.Name -eq 'react-native' } |
  ForEach-Object { Get-ChildItem $_.FullName -File -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } |
  ForEach-Object { $b = [IO.File]::ReadAllBytes($_.FullName); Remove-Item -LiteralPath $_.FullName -Force; [IO.File]::WriteAllBytes($_.FullName, $b) } }
```
