#!/bin/bash
set -euo pipefail

# Passwords generated with openssl rand -hex 32 are shell-safe for this init command.
mongosh --quiet \
  --username "$MONGO_INITDB_ROOT_USERNAME" \
  --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --eval "db.getSiblingDB('dicey').createUser({ user: '$MONGO_APP_USERNAME', pwd: '$MONGO_APP_PASSWORD', roles: [{ role: 'readWrite', db: 'dicey' }] });"
