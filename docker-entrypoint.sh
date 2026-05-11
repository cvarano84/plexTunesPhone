#!/bin/sh
set -e

echo "Plex Jukebox - Starting up..."

DB_HOST="$(node -e "const url = new URL(process.env.DATABASE_URL); console.log(url.hostname)")"
DB_PORT="$(node -e "const url = new URL(process.env.DATABASE_URL); console.log(url.port || '5432')")"
export DB_HOST DB_PORT

echo "Waiting for database TCP connection at $DB_HOST:$DB_PORT..."
MAX_RETRIES="${DB_CONNECT_MAX_RETRIES:-60}"
RETRY_COUNT=0
until node -e "const net = require('net'); const socket = net.connect(Number(process.env.DB_PORT), process.env.DB_HOST); socket.setTimeout(2000); socket.on('connect', () => { socket.destroy(); process.exit(0); }); socket.on('timeout', () => { socket.destroy(); process.exit(1); }); socket.on('error', () => process.exit(1));"; do
  RETRY_COUNT=$((RETRY_COUNT + 1))
  if [ "$RETRY_COUNT" -ge "$MAX_RETRIES" ]; then
    echo "Could not reach database TCP endpoint after $MAX_RETRIES attempts."
    break
  fi
  echo "Waiting for database TCP endpoint... (attempt $RETRY_COUNT/$MAX_RETRIES)"
  sleep 2
done

echo "Applying database schema..."
MAX_RETRIES="${DB_PUSH_MAX_RETRIES:-60}"
RETRY_COUNT=0
until node node_modules/prisma/build/index.js db push --skip-generate --accept-data-loss; do
  RETRY_COUNT=$((RETRY_COUNT + 1))
  if [ "$RETRY_COUNT" -ge "$MAX_RETRIES" ]; then
    echo "Database schema push failed after $MAX_RETRIES attempts. Starting anyway..."
    break
  fi
  echo "Waiting for database/schema access... (attempt $RETRY_COUNT/$MAX_RETRIES)"
  sleep 2
done

echo "Database startup step complete."
echo "Starting Plex Jukebox server..."
exec "$@"
