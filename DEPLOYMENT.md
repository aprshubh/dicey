# Dicey backend — Oracle Cloud deployment

The production stack targets the Oracle Ampere A1 ARM64 VM and runs with Docker Compose.

## Services and persistence

- Backend: Node.js 22 API, private Compose network only.
- MongoDB 8: authentication enabled, application user restricted to readWrite on database dicey, WiredTiger cache set to 1 GB.
- Redis 8: AOF persistence, password authentication, 250 MB max-memory and noeviction. Redis contains refresh sessions, reset tokens, revocations and rate-limit counters; do not use an eviction policy.
- Nginx: public reverse proxy. Database and Redis ports are not published.
- MongoDB and Redis use named Docker volumes. These survive container recreation, not loss of the VM or boot volume.

## Oracle networking

Allow inbound TCP 22 only from your administrator IP/CIDR, and TCP 80/443 from the internet. Do not open 27017, 6379 or 10000. Use SSH tunnelling for database administration.

## First deployment

1. Assign a reserved public IP if a stable endpoint is required and point the `www.dicey.in` DNS A record to it. The frontend and API use this same host.
2. Install Docker Engine and the Compose plugin on Ubuntu ARM64 using Docker's official Ubuntu instructions.
3. Enable Linux memory overcommit for Redis persistence:
   ```bash
   echo 'vm.overcommit_memory=1' | sudo tee /etc/sysctl.d/99-dicey-redis.conf
   sudo sysctl --system
   ```
4. Clone the repository and checkout the reviewed deployment branch/merged commit.
5. Create runtime configuration in the repository root: cp .env.example .env
6. Edit root .env. Set unique long random Mongo root/app passwords, Redis password, two different JWT secrets, exact CLIENT_URL, Resend API key, verified MAIL_FROM and APP_URL. Generate each secret with openssl rand -hex 32.
7. Protect the file: chmod 600 .env
8. Start and inspect: docker compose up -d --build; docker compose ps; docker compose logs -f backend
9. Verify: curl -fsS http://127.0.0.1/health and curl -fsS http://127.0.0.1/readyz

The backend receives only the app-level MongoDB and Redis credentials; the Mongo root credentials stay out of the backend container. Mongo's init script creates the least-privilege dicey_app user only when the Mongo data volume is initialized for the first time. Changing environment values does not rotate credentials in an existing volume; rotate the database user explicitly before changing app credentials.

## Enable HTTPS

The checked-in Nginx config is an HTTP bootstrap config for ACME issuance. Set real DNS and make sure port 80 reaches the VM.

1. Create directories: mkdir -p certbot/www certbot/conf
2. Request a certificate covering both apex and `www` domains: docker compose run --rm certbot certonly --webroot -w /var/www/certbot --cert-name www.dicey.in -d dicey.in -d www.dicey.in --email you@dicey.in --agree-tos --no-eff-email
3. Copy nginx/tls.conf.example to nginx/default.conf. If you use a different domain, replace `www.dicey.in` and the matching certificate paths.
4. Validate and reload: docker compose exec nginx nginx -t; docker compose restart nginx
5. Schedule bash /opt/dicey/app/scripts/renew-certificates.sh daily on the host (for example, 15 3 * * * cd /opt/dicey/app && bash scripts/renew-certificates.sh >> /var/log/dicey-certbot-renew.log 2>&1) and verify renewal periodically.

Production password-reset email is sent through Resend. Verify the sender domain in Resend, set RESEND_API_KEY and MAIL_FROM, and test delivery before launch. Do not call the deployment production-ready until DNS, HTTPS, frontend CORS and email delivery are verified.

## Frontend project structure

The React/Vite frontend is kept separately under `client/`; backend code and its Docker build context stay under `server/`. `client/Dockerfile` builds the SPA and packages its output into the Nginx image at `/var/www/frontend`. Nginx proxies `/api/*` and `/realtime` to the backend, so the app uses the same HTTPS origin. Set `CLIENT_URL` and `APP_URL` to that public origin (the checked-in deployment workflow uses `https://www.dicey.in`).

1. Frontend source and dependencies are isolated in `client/`; `client/.dockerignore` excludes dependencies, output, and local configuration.
2. Backend source and dependencies are isolated in `server/`; `server/.dockerignore` excludes generated files and local configuration from backend image builds.
3. Compose builds the frontend image from `client/` automatically. Local full-stack startup is `docker compose -f docker-compose.dev.yml up -d --build`; production deploy builds a version-tagged frontend image alongside the backend release.

## Backups and restore

Run bash scripts/backup-mongodb.sh. Local backups are retained for 14 days. To schedule a daily backup at 02:00 UTC, add this cron entry (adjust the path): 0 2 * * * cd /opt/dicey/app && bash scripts/backup-mongodb.sh >> /var/log/dicey-backup.log 2>&1. Local backups alone do not protect against VM/volume loss. For an automatic off-VM copy, install and configure the OCI CLI to use the VM's instance principal, create a private Object Storage bucket, then set `OCI_NAMESPACE` and `OCI_BUCKET_NAME` in the backup script's environment. `scripts/backup-mongodb.sh` uploads each archive under `dicey/mongodb/` when `OCI_BUCKET_NAME` is set. Grant the instance principal only the required object create/read permissions, enable a bucket lifecycle retention rule, restrict bucket access, and test restore procedures before launch.

Restore example after stopping API writes:
gunzip -c backups/mongodb/dicey-YYYYMMDDTHHMMSSZ.archive.gz | docker compose exec -T mongodb mongorestore --username "$MONGO_ROOT_USERNAME" --password "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --drop

## Operations

Monitor docker compose ps, docker stats, df -h and free -h. Check /health for liveness and /readyz for MongoDB/Redis readiness. Keep Ubuntu, Docker and images patched. Back up before upgrades. Never run docker compose down -v on production data. Configure Oracle monitoring/alerts for disk, CPU and VM availability. Store backups off-VM and test restores.

## ARM64

Official Node.js, MongoDB, Redis and Nginx images publish ARM64 variants. The build runs on the Oracle host, so Docker selects the host architecture. CI currently validates TypeScript and application compilation; perform an ARM64 image build on the target VM before production cutover.

## GitHub Actions CI/CD

The repository workflow validates TypeScript, runs the authentication integration suite against temporary MongoDB/Redis services, validates the Compose file and builds AMD64 + ARM64 images. The MongoDB CI service sets `GLIBC_TUNABLES=glibc.pthread.rseq=1` to avoid a false-positive startup guard on the hosted runner kernel; production remains on the pinned MongoDB major version and must be smoke-tested on the actual Oracle host. Pull requests only validate; pushing to main publishes a multi-platform image to GHCR and deploys the Compose stack.

Before merging the deployment PR, prepare the Oracle VM:

1. Install Docker Engine and the Docker Compose plugin.
2. Create the production environment file at /opt/dicey/.env using the variables from the root .env.example. Keep it outside the synced application directory and set permissions to 600.
3. Ensure the SSH deployment user can run Docker commands and write to /opt/dicey/app.
4. Ensure DNS, TLS bootstrap, MongoDB/Redis persistence, and Resend settings are configured.

Configure these GitHub Actions secrets in the repository:
- ORACLE_SSH_PRIVATE_KEY: private SSH key for the deployment user.
- ORACLE_SSH_KNOWN_HOSTS: verified known_hosts entry for the VM.
- ORACLE_SERVER_HOST: VM public IP or DNS hostname.
- ORACLE_SERVER_USER: SSH username.
- GHCR_USERNAME: GitHub username with package read access.
- GHCR_PULL_TOKEN: token with read:packages permission for the private GHCR image.

On a push to main, Actions publishes an immutable SHA-tagged image and updates /opt/dicey/app using Docker Compose. The workflow keeps /opt/dicey/.env, the server-specific nginx/default.conf, TLS material and persistent data directories outside the source sync. It seeds the bootstrap Nginx config only on first deployment, takes a local MongoDB backup when the database is already running, checks backend and Nginx readiness, and attempts to roll back to the previous image if readiness fails.

Do not merge until the VM environment file and all required Actions secrets are configured. A successful GitHub workflow is not a substitute for a first-run manual smoke test on the actual Oracle ARM64 VM.
