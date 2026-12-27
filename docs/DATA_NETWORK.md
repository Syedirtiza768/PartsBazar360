# Data network

**Last reviewed:** 2026-12-27

`postgres`, `redis` and `opensearch` are on `data-network`. Only `api` and
`worker` join it as well as `app-network`, where nginx, the portals,
`private-image-proxy` and DealSEAL live. OpenSearch still has no password, so
this separation is what keeps the web-facing containers out of it.

A one-off job that needs the database or search runs with
`--network partsbazar360_data-network`.

## Moving a running server over (once)

Restarts Postgres, Redis, OpenSearch, the API and the worker, so pick a quiet
hour. Run from `/home/ubuntu/PartsBazar360`. Do not use `update.sh` for this:
it rebuilds every image.

```bash
export AWS_SHARED_CREDENTIALS_HOST_PATH=/home/ubuntu/.aws/credentials
C="docker compose -f docker-compose.yml -f docker-compose.private-images.yml"

# 1. Fresh database backup; the second command must list tables.
F=/home/ubuntu/db-backups/pre-data-network-$(date +%Y%m%d-%H%M).dump
docker exec partsbazar360-postgres-1 pg_dump -U partsbazar_user -Fc partsbazar_db > "$F"
docker exec -i partsbazar360-postgres-1 pg_restore -l < "$F" | grep -c "TABLE DATA"

# 2. Keep the old compose file and crontab, then pull. The only hand edit on the
#    server (ANTHROPIC_API_KEY) is now in the repository.
cp docker-compose.yml ../docker-compose.yml.pre-data-network
crontab -l > ../crontab.pre-data-network
git diff docker-compose.yml        # expect only the ANTHROPIC_API_KEY line
git checkout -- docker-compose.yml
git pull --ff-only origin main

# 3. Preview. Expect the data network to be created and only postgres, redis,
#    opensearch, api and worker recreated. Stop if anything else is listed.
$C up -d --no-build --dry-run

# 4. Apply, then restart nginx because the API has a new address.
$C up -d --no-build
docker restart partsbazar360-nginx-1

# 5. Move the nightly photo grading job.
crontab -l | sed 's/--network partsbazar360_app-network partsbazar360-api/--network partsbazar360_data-network partsbazar360-api/' | crontab -
crontab -l | grep pb-grade
```

## Check

```bash
docker exec partsbazar360-nginx-1 getent hosts opensearch || echo "nginx cannot see search (good)"
docker exec dealseal-app getent hosts postgres || echo "DealSEAL cannot see our database (good)"
docker ps --format '{{.Names}} {{.Status}}' | grep partsbazar360
```

Then open a search on the storefront, a part page, the admin portal and
DealSEAL, and run the grading command from the crontab once by hand. The API can
answer 500 for the first minute after a restart.

## Undo

```bash
cp ../docker-compose.yml.pre-data-network docker-compose.yml
$C up -d --no-build
docker restart partsbazar360-nginx-1
crontab ../crontab.pre-data-network
```

`git checkout -- docker-compose.yml` before the next pull.
