#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"

bash scripts/local-check.sh

status_json="$(curl --fail --silent http://127.0.0.1:5050/api/setup/status)" || {
  echo "The local API is not running. Start it with: npm run local:start"
  exit 1
}

STATUS_JSON="$status_json" node --input-type=module -e '
  const status = JSON.parse(process.env.STATUS_JSON);
  const checks = [
    ["API", status.apiReady],
    ["Database", status.databaseReady],
    ["Plaid credentials", status.plaidConfigured],
    ["Institution connected", status.connectedInstitutions > 0],
    ["Initial sync", status.liveDataReady],
  ];
  for (const [label, ready] of checks) {
    console.log(`${ready ? "✓" : "○"} ${label}`);
  }
  console.log(`Mode: ${status.dataMode}`);
  console.log(`Accounts: ${status.connectedAccounts}`);
  console.log(`Last sync: ${status.lastSync ?? "waiting"}`);
  if (!status.apiReady || !status.databaseReady || !status.plaidConfigured) {
    process.exitCode = 1;
  }
'
