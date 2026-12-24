const address = process.env.FINANCE_OS_URL || "http://127.0.0.1:3000";

async function getJson(path) {
  const response = await fetch(`${address}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

try {
  const health = await getJson("/health");
  const setup = await getJson("/api/setup/status");
  const snapshot = await getJson("/api/dashboard");
  const diagnostics = await getJson("/api/transactions/diagnostics");

  console.log(`Local app: ${health.status}`);
  console.log(`SQLite: ${setup.databaseReady ? "ready" : "not ready"}`);
  console.log(`Plaid keys: ${setup.plaidConfigured ? "present" : "missing"}`);
  console.log(`Connection mode: ${setup.connectionMode}`);
  console.log(`Storage: ${setup.storageProfile}`);
  console.log(`OAuth return: ${setup.oauthConfigured ? "configured" : "not configured"}`);
  console.log(`Institutions: ${setup.connectedInstitutions}`);
  console.log(`Accounts: ${setup.connectedAccounts}`);
  console.log(`Successful syncs: ${setup.successfulSyncs}`);
  console.log(`Partial syncs: ${setup.partialSyncs}`);
  console.log(`Data mode: ${setup.dataMode}`);
  console.log(`Transactions stored: ${diagnostics.storedTransactions}`);
  console.log(`Investment Link: ${setup.investmentLinkEnabled ? "enabled" : "not enabled"}`);
  console.log(`Investment activity: ${setup.investmentHistoryEnabled ? "enabled" : "not enabled"} · ${setup.dataCoverage.investmentTransactionCount} stored rows`);
  for (const institution of setup.dataCoverage.institutions) {
    if (institution.source === "plaid") console.log(`Connection readiness: ${institution.institution} · ${institution.tokenState} · investment history ${institution.investmentState}`);
  }
  for (const institution of diagnostics.institutions) {
    console.log(
      `Transaction source: ${institution.institution} · ${institution.state} · ${institution.transactionCount} rows${institution.errorCode ? ` · ${institution.errorCode}` : ""}`,
    );
  }
  console.log(`Dashboard metrics: ${snapshot.metrics.length}`);
} catch {
  console.error(
    `Finance OS is not responding at ${address}. Run npm run dev in another terminal first.`,
  );
  process.exit(1);
}
