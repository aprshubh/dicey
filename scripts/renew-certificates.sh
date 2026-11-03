#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose run --rm certbot renew
docker compose exec -T nginx nginx -s reload
