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

1. Assign a reserved public IP if a stable endpoint is required and point the API DNS A record to it.
2. Install Docker Engine and the Compose plugin on Ubuntu ARM64 using Docker's official Ubuntu instructions.
3. Clone the repository and checkout the reviewed deployment branch/merged commit.
4. Create runtime configuration in the repository root: cp .env.example .env
5. Edit root .env. Set unique long random Mongo root/app passwords, Redis password, two different JWT secrets, exact CLIENT_URL, Resend API key, verified MAIL_FROM and APP_URL. Generate each secret with openssl rand -hex 32. Generate secrets with: openssl rand -hex 32
6. Protect the file: chmod 600 .env
7. Start and inspect: docker compose up -d --build; docker compose ps; docker compose logs -f backend
8. Verify: curl -fsS http://127.0.0.1/health and curl -fsS http://127.0.0.1/readyz

The backend receives only the app-level MongoDB and Redis credentials; the Mongo root credentials stay out of the backend container. Mongo's init script creates the least-privilege dicey_app user only when the Mongo data volume is initialized for the first time. Changing environment values does not rotate credentials in an existing volume; rotate the database user explicitly before changing app credentials.

## Enable HTTPS

The checked-in Nginx config is an HTTP bootstrap config for ACME issuance. Set real DNS and make sure port 80 reaches the VM.

1. Create directories: mkdir -p certbot/www certbot/conf
2. Request a certificate: docker compose run --rm certbot certonly --webroot -w /var/www/certbot -d api.your-domain.example --email you@your-domain.example --agree-tos --no-eff-email
3. Copy nginx/tls.conf.example to nginx/default.conf and replace every api.example.com with the real API hostname.
4. Validate and reload: docker compose exec nginx nginx -t; docker compose restart nginx
5. Schedule bash /absolute/path/to/scripts/renew-certificates.sh daily on the host and verify renewal periodically.

Production password-reset email is sent through Resend. Verify the sender domain in Resend, set RESEND_API_KEY and MAIL_FROM, and test delivery before launch. Do not call the deployment production-ready until DNS, HTTPS, frontend CORS and email delivery are verified.

## Backups and restore

Run bash scripts/backup-mongodb.sh. Local backups are retained for 14 days. Copy backups to Oracle Object Storage or another off-VM destination; local backups alone do not protect against VM/volume loss. Encrypt backups and restrict access. Test restore procedures before launch.

Restore example after stopping API writes:
gunzip -c backups/mongodb/dicey-YYYYMMDDTHHMMSSZ.archive.gz | docker compose exec -T mongodb mongorestore --username "$MONGO_ROOT_USERNAME" --password "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --drop

## Operations

Monitor docker compose ps, docker stats, df -h and free -h. Check /health for liveness and /readyz for MongoDB/Redis readiness. Keep Ubuntu, Docker and images patched. Back up before upgrades. Never run docker compose down -v on production data. Configure Oracle monitoring/alerts for disk, CPU and VM availability. Store backups off-VM and test restores.

## ARM64

Official Node.js, MongoDB, Redis and Nginx images publish ARM64 variants. The build runs on the Oracle host, so Docker selects the host architecture. CI currently validates TypeScript and application compilation; perform an ARM64 image build on the target VM before production cutover.
