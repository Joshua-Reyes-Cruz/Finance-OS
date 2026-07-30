#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required. Install Docker Desktop, then run this check again."
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose is required. Update Docker Desktop, then run this check again."
  exit 1
fi

if [[ ! -f .env.local ]]; then
  echo "Missing .env.local. Run: cp .env.example .env.local"
  exit 1
fi

read_env_value() {
  local key="$1"
  awk -v key="$key" '
    index($0, key "=") == 1 {
      sub("^[^=]*=", "")
      print
      exit
    }
  ' .env.local
}

plaid_client_id="$(read_env_value "PLAID_CLIENT_ID")"
plaid_secret="$(read_env_value "PLAID_SANDBOX_SECRET")"
if [[ -z "${plaid_secret}" ]]; then
  plaid_secret="$(read_env_value "PLAID_SECRET")"
fi

if [[ -z "$plaid_client_id" || -z "$plaid_secret" ]]; then
  echo "Plaid Sandbox keys are missing from .env.local."
  echo "Add PLAID_CLIENT_ID and PLAID_SANDBOX_SECRET from the Plaid dashboard."
  exit 1
fi

echo "Local prerequisites are ready."
echo "Plaid credentials are present (values hidden)."
echo "Services will bind only to 127.0.0.1."
