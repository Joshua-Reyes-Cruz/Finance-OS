import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";
import { LocalFinanceService } from "../local-api/finance-api.mjs";

const fixedNow = new Date("2026-07-29T12:00:00.000Z");

function testEnvironment() {
  return {
    PLAID_CLIENT_ID: "sandbox-client",
    PLAID_SANDBOX_SECRET: "sandbox-secret",
    FINANCE_OS_DATA_MODE: "sandbox",
    FINANCE_OS_TRANSACTION_HISTORY_DAYS: "730",
    FINANCE_OS_TIME_ZONE: "UTC",
    FINANCE_OS_CHECKING_FLOOR: "2000",
    FINANCE_OS_MONTHLY_INVESTMENT: "1750",
    FINANCE_OS_AUTO_SYNC: "false",
  };
}

test("an empty local database returns a truthful local-empty snapshot", () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-empty-"));
  const service = new LocalFinanceService({
    env: { FINANCE_OS_AUTO_SYNC: "false" },
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
  });

  try {
    const status = service.getSetupStatus();
    const snapshot = service.getSnapshot();

    assert.equal(status.dataMode, "local-empty");
    assert.equal(status.databaseReady, true);
    assert.equal(status.plaidConfigured, false);
    assert.equal(status.connectionMode, "sandbox");
    assert.equal(status.configuredHistoryDays, 730);
    assert.equal(status.dataCoverage.storedTransactions, 0);
    assert.equal(snapshot.accounts.length, 0);
    assert.equal(snapshot.transactions.length, 0);
    assert.equal(snapshot.metrics.find((item) => item.id === "net-worth").value, 0);
    assert.equal(snapshot.insights[0].id, "connect-first-account");
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Plaid exchange, sync, encryption, and dashboard calculations work together", async () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-sync-"));
  const requests = [];

  const responses = {
    "/link/token/create": {
      link_token: "link-sandbox-123",
    },
    "/item/public_token/exchange": {
      access_token: "access-sandbox-private",
      item_id: "item-123",
    },
    "/item/get": {
      item: { institution_id: "ins_123" },
    },
    "/institutions/get_by_id": {
      institution: { name: "Plaid Test Bank" },
    },
    "/accounts/get": {
      accounts: [
        {
          account_id: "checking-1",
          name: "Sandbox Checking",
          mask: "1111",
          type: "depository",
          subtype: "checking",
          balances: {
            current: 5000,
            available: 4900,
            iso_currency_code: "USD",
          },
        },
        {
          account_id: "credit-1",
          name: "Sandbox Card",
          mask: "2222",
          type: "credit",
          subtype: "credit card",
          balances: {
            current: 300,
            limit: 5000,
            iso_currency_code: "USD",
          },
        },
        {
          account_id: "investment-1",
          name: "Sandbox Brokerage",
          mask: "3333",
          type: "investment",
          subtype: "brokerage",
          balances: {
            current: 1800,
            iso_currency_code: "USD",
          },
        },
      ],
    },
    "/transactions/sync": {
      added: [
        {
          transaction_id: "payroll-1",
          account_id: "checking-1",
          name: "Example Payroll",
          merchant_name: "Example Payroll",
          amount: -3000,
          pending: false,
          payment_channel: "ach",
          date: "2026-07-26",
          personal_finance_category: {
            primary: "INCOME",
            detailed: "INCOME_WAGES",
          },
        },
        {
          transaction_id: "dining-1",
          account_id: "credit-1",
          name: "Chipotle",
          merchant_name: "Chipotle",
          amount: 20,
          pending: false,
          payment_channel: "in store",
          date: "2026-07-27",
          personal_finance_category: {
            primary: "FOOD_AND_DRINK",
            detailed: "FOOD_AND_DRINK_FAST_FOOD",
          },
        },
        {
          transaction_id: "historical-1",
          account_id: "credit-1",
          name: "Historical Coffee",
          merchant_name: "Historical Coffee",
          amount: 7,
          pending: false,
          payment_channel: "in store",
          date: "2024-07-29",
          personal_finance_category: {
            primary: "FOOD_AND_DRINK",
            detailed: "FOOD_AND_DRINK_COFFEE",
          },
        },
      ],
      modified: [],
      removed: [],
      next_cursor: "cursor-1",
      has_more: false,
    },
    "/transactions/recurring/get": {
      outflow_streams: [
        {
          stream_id: "stream-1",
          account_id: "credit-1",
          merchant_name: "Example Video",
          average_amount: { amount: 15 },
          frequency: "MONTHLY",
          predicted_next_date: "2026-08-02",
          status: "MATURE",
          personal_finance_category: { primary: "ENTERTAINMENT" },
        },
      ],
    },
    "/investments/holdings/get": {
      securities: [
        {
          security_id: "security-1",
          ticker_symbol: "VTI",
          name: "Vanguard Total Stock Market ETF",
        },
      ],
      holdings: [
        {
          account_id: "investment-1",
          security_id: "security-1",
          institution_value: 2000,
          cost_basis: 1000,
        },
      ],
    },
  };

  const fetchImpl = async (url, options) => {
    const path = new URL(url).pathname;
    const body = JSON.parse(options.body);
    requests.push({ path, body });
    assert.equal(body.client_id, "sandbox-client");
    assert.equal(body.secret, "sandbox-secret");
    const payload = responses[path];
    if (!payload) return Response.json({ error_message: "Missing fixture" }, { status: 404 });
    return Response.json(payload);
  };

  const service = new LocalFinanceService({
    env: testEnvironment(),
    fetchImpl,
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
  });

  try {
    const link = await service.createLinkToken();
    const result = await service.exchangePublicToken("public-sandbox-123");
    const status = service.getSetupStatus();
    const snapshot = service.getSnapshot();
    const calendar = service.getCalendarMonth("2026-07");
    const stored = service.db
      .prepare("SELECT encrypted_access_token FROM institutions")
      .get();

    assert.equal(link.linkToken, "link-sandbox-123");
    assert.equal(link.requestedHistoryDays, 730);
    assert.equal(link.connectionMode, "sandbox");
    const linkRequest = requests.find((request) => request.path === "/link/token/create");
    assert.equal(linkRequest.body.transactions.days_requested, 730);
    assert.deepEqual(linkRequest.body.optional_products, ["investments"]);
    assert.deepEqual(result, {
      institutions: 1,
      added: 3,
      modified: 0,
      removed: 0,
    });
    assert.equal(status.dataMode, "local-live");
    assert.equal(status.connectionMode, "sandbox");
    assert.equal(status.storageProfile, "Isolated Sandbox vault");
    assert.equal(status.configuredHistoryDays, 730);
    assert.equal(status.connectedAccounts, 3);
    assert.equal(status.successfulSyncs, 1);
    assert.notEqual(stored.encrypted_access_token, "access-sandbox-private");
    assert.match(stored.encrypted_access_token, /^v1\./);

    assert.equal(
      snapshot.metrics.find((item) => item.id === "net-worth").value,
      6700,
    );
    assert.equal(snapshot.metrics.find((item) => item.id === "cash").value, 5000);
    assert.equal(
      snapshot.metrics.find((item) => item.id === "investments").value,
      2000,
    );
    assert.equal(
      snapshot.metrics.find((item) => item.id === "credit-cards").value,
      300,
    );
    assert.equal(snapshot.metrics.find((item) => item.id === "income").value, 3000);
    assert.equal(snapshot.metrics.find((item) => item.id === "spending").value, 20);
    assert.equal(snapshot.moneyFlow.externalIncome, 3000);
    assert.equal(snapshot.moneyFlow.actualSpending, 20);
    assert.equal(snapshot.moneyFlow.netRetained, 2980);
    assert.equal(snapshot.moneyFlow.month, "2026-07");
    assert.deepEqual(snapshot.moneyFlow.incomeSources.map((source) => source.name), [
      "Example Payroll",
    ]);
    assert.equal(snapshot.moneyFlow.incomeSources[0].amount, 3000);
    assert.equal(snapshot.moneyFlow.activeSpendDays, 1);
    assert.equal(snapshot.moneyFlow.averageDailySpend, 20);
    assert.equal(snapshot.moneyFlow.largestSpendDay, 20);
    assert.equal(snapshot.moneyFlowHistory.length, 25);
    assert.equal(snapshot.moneyFlowHistory.at(-1).month, "2024-07");
    assert.equal(snapshot.transactions[0].isoDate, "2026-07-27");
    assert.equal(snapshot.subscriptions[0].merchant, "Example Video");
    assert.equal(snapshot.holdings[0].symbol, "VTI");
    assert.equal(snapshot.holdings[0].allocation, 100);
    assert.equal(snapshot.netWorthHistory.at(-1).netWorth, 6700);
    assert.equal(status.dataCoverage.storedTransactions, 3);
    assert.equal(status.dataCoverage.oldestTransactionDate, "2024-07-29");
    assert.equal(status.dataCoverage.newestTransactionDate, "2026-07-27");
    assert.equal(status.dataCoverage.institutions[0].requestedHistoryDays, 730);
    assert.equal(status.dataCoverage.institutions[0].transactionCount, 3);
    assert.equal(calendar.month, "2026-07");
    assert.equal(calendar.externalIncome, snapshot.moneyFlow.externalIncome);
    assert.equal(calendar.actualSpending, snapshot.moneyFlow.actualSpending);
    assert.equal(calendar.transactions.length, 2);
    assert.equal(calendar.activeTransactionDays, 2);
    assert.equal(calendar.days.find((day) => day.date === "2026-07-26").income, 3000);
    assert.equal(calendar.days.find((day) => day.date === "2026-07-27").spending, 20);
    assert.throws(() => service.getCalendarMonth("July 2026"), /YYYY-MM/);
    assert.ok(requests.some((request) => request.path === "/transactions/sync"));
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("real mode uses the Production secret, OAuth return, and isolated mode stamp", async () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-real-"));
  const databasePath = resolve(directory, "shared.db");
  const keyPath = resolve(directory, "shared.key");
  const requests = [];
  const realEnvironment = {
    PLAID_CLIENT_ID: "production-client",
    PLAID_PRODUCTION_SECRET: "production-secret",
    PLAID_SANDBOX_SECRET: "sandbox-secret-that-must-not-be-used",
    PLAID_REDIRECT_URI: "https://example.test/oauth",
    FINANCE_OS_DATA_MODE: "real",
    FINANCE_OS_REAL_DATA_ACK: "I_UNDERSTAND",
    FINANCE_OS_TRANSACTION_HISTORY_DAYS: "999",
    FINANCE_OS_AUTO_SYNC: "false",
  };
  const service = new LocalFinanceService({
    env: realEnvironment,
    databasePath,
    keyPath,
    now: () => fixedNow,
    fetchImpl: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return Response.json({ link_token: "link-production-123" });
    },
  });

  try {
    const link = await service.createLinkToken();
    const status = service.getSetupStatus();
    assert.equal(link.linkToken, "link-production-123");
    assert.equal(link.requestedHistoryDays, 730);
    assert.equal(status.connectionMode, "real");
    assert.equal(status.plaidEnvironment, "production");
    assert.equal(status.oauthConfigured, true);
    assert.equal(status.realDataAcknowledged, true);
    assert.equal(status.storageProfile, "Isolated real-data vault");
    assert.match(requests[0].url, /^https:\/\/production\.plaid\.com\//);
    assert.equal(requests[0].body.secret, "production-secret");
    assert.equal(requests[0].body.redirect_uri, "https://example.test/oauth");
    assert.equal(requests[0].body.transactions.days_requested, 730);
  } finally {
    service.close();
  }

  assert.throws(
    () =>
      new LocalFinanceService({
        env: { ...realEnvironment, FINANCE_OS_DATA_MODE: "sandbox" },
        databasePath,
        keyPath,
        now: () => fixedNow,
      }),
    /belongs to Finance OS real mode/,
  );
  rmSync(directory, { recursive: true, force: true });
});

test("real mode remains locked without the exact safety acknowledgement", () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-locked-"));
  const service = new LocalFinanceService({
    env: {
      PLAID_CLIENT_ID: "production-client",
      PLAID_PRODUCTION_SECRET: "production-secret",
      FINANCE_OS_DATA_MODE: "real",
      FINANCE_OS_REAL_DATA_ACK: "missing",
      FINANCE_OS_AUTO_SYNC: "false",
    },
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
  });

  try {
    const status = service.getSetupStatus();
    assert.equal(status.connectionMode, "real");
    assert.equal(status.realDataAcknowledged, false);
    assert.equal(status.plaidConfigured, false);
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
