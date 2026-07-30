#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"

bash scripts/local-check.sh

echo "Starting PostgreSQL and the Finance OS API..."
docker compose --env-file .env.local up --build -d

echo "Waiting for the local API..."
api_ready="false"
for _ in $(seq 1 30); do
  if curl --fail --silent http://127.0.0.1:5050/health >/dev/null; then
    api_ready="true"
    break
  fi
  sleep 2
done

if [[ "$api_ready" != "true" ]]; then
  echo "The API did not become healthy. Run: docker compose --env-file .env.local logs api"
  exit 1
fi

echo "Finance OS is ready at http://localhost:3000/setup"
echo "Use Ctrl+C to stop the interface. Run npm run local:stop to stop local services."
exec env NEXT_PUBLIC_API_BASE_URL=http://localhost:5050 npm run dev -- --port 3000
