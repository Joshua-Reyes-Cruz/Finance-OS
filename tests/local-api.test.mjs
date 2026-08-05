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
    PLAID_SECRET: "sandbox-secret",
    PLAID_ENVIRONMENT: "sandbox",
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
    const stored = service.db
      .prepare("SELECT encrypted_access_token FROM institutions")
      .get();

    assert.equal(link.linkToken, "link-sandbox-123");
    const linkRequest = requests.find((request) => request.path === "/link/token/create");
    assert.equal(linkRequest.body.transactions.days_requested, 730);
    assert.deepEqual(linkRequest.body.optional_products, ["investments"]);
    assert.deepEqual(result, {
      institutions: 1,
      added: 2,
      modified: 0,
      removed: 0,
    });
    assert.equal(status.dataMode, "local-live");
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
    assert.ok(snapshot.moneyFlowHistory.length >= 1);
    assert.equal(snapshot.transactions[0].isoDate, "2026-07-27");
    assert.equal(snapshot.subscriptions[0].merchant, "Example Video");
    assert.equal(snapshot.holdings[0].symbol, "VTI");
    assert.equal(snapshot.holdings[0].allocation, 100);
    assert.equal(snapshot.netWorthHistory.at(-1).netWorth, 6700);
    assert.ok(requests.some((request) => request.path === "/transactions/sync"));
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
