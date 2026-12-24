import assert from "node:assert/strict";
import { mkdtempSync, renameSync, rmSync } from "node:fs";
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

function payrollStatement(overrides = {}) {
  return {
    schema_version: "finance-os-payroll-v1",
    statement_id: `payroll:${"b".repeat(32)}`,
    employer: "Example Employer",
    pay_date: "2026-07-15",
    period_start: "2026-07-01",
    period_end: "2026-07-15",
    pay_frequency: "semimonthly",
    base_salary: 5000,
    stock_award_income: 0,
    other_earnings: 0,
    total_earnings: 5000,
    federal_income_tax: 700,
    social_security_tax: 300,
    medicare_tax: 70,
    wa_cares_tax: 30,
    total_taxes: 1100,
    hsa_employee_contribution: 100,
    employee_life_insurance: 10,
    long_term_disability_imputed_income: 0,
    espp_contribution: 400,
    total_benefits: 510,
    retirement_401k_pretax: 1000,
    retirement_401k_roth: 0,
    total_retirement: 1000,
    imputed_life_insurance: 0,
    espp_disqualifying_disposition: 0,
    employer_401k_match: 500,
    employer_hsa_contribution: 50,
    stock_award_taxes_offset: 0,
    long_term_disability_offset: 0,
    stock_award_income_offset: 0,
    total_other_deductions: 0,
    federal_taxable_wages: 3900,
    net_pay: 2390,
    employee_direct_investments: 1500,
    employer_direct_investments: 550,
    stock_award_net_value: 0,
    wealth_received: 4440,
    paystub_reconciliation_difference: 0,
    source_file: "demo-pay-statement.pdf",
    source_document_sha256: "a".repeat(64),
    ...overrides,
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
      transactionCount: 3,
      transactionState: "ready",
      warning: null,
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
    assert.equal(requests[0].body.optional_products, undefined);
    assert.equal(status.investmentLinkEnabled, false);
    await assert.rejects(() => service.createLinkToken({ mode: "investments" }), /Production access/);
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

test("investment-only linking and paginated history stay separate from bank totals; update mode preserves the Item", async () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-investment-activity-"));
  const dbPath = resolve(directory, "finance.db");
  const keyPath = resolve(directory, "token.key");
  const requests = [];
  let failHistory = false;
  const service = new LocalFinanceService({
    env: { ...testEnvironment(), FINANCE_OS_PLAID_INVESTMENT_HISTORY_ENABLED: "true" },
    databasePath: dbPath, keyPath, now: () => fixedNow,
    fetchImpl: async (url, options) => {
      const path = new URL(url).pathname;
      const body = JSON.parse(options.body);
      requests.push({ path, body });
      if (path === "/link/token/create") return Response.json({ link_token: "link-investment-fixture" });
      if (path === "/item/public_token/exchange") return Response.json({ access_token: "access-investment-fixture", item_id: "item-investment" });
      if (path === "/item/get") return Response.json({ item: { institution_id: "ins-investment" } });
      if (path === "/institutions/get_by_id") return Response.json({ institution: { name: "Example Retirement" } });
      if (path === "/accounts/get") return Response.json({ accounts: [{ account_id: "retirement-a", name: "401(k)", type: "investment", subtype: "401k", balances: { current: 2000, iso_currency_code: "USD" } }] });
      if (path === "/investments/holdings/get") return Response.json({ holdings: [{ account_id: "retirement-a", security_id: "security-a", institution_value: 2000, cost_basis: 1500 }], securities: [{ security_id: "security-a", ticker_symbol: "EXAMPLE", name: "Example Fund" }] });
      if (path === "/investments/transactions/get") {
        assert.equal(body.start_date, "2024-07-29");
        assert.equal(body.end_date, "2026-07-29");
        if (failHistory && body.options.offset > 0) return Response.json({ error_code: "PRODUCT_NOT_READY", error_message: "History preparing" }, { status: 400 });
        const firstPage = body.options.offset === 0;
        return Response.json({ total_investment_transactions: 2, securities: [{ security_id: "security-a", ticker_symbol: "EXAMPLE" }], investment_transactions: [{ investment_transaction_id: firstPage ? "invest-buy" : "invest-dividend", account_id: "retirement-a", security_id: "security-a", date: firstPage ? "2026-07-15" : "2026-07-01", amount: firstPage ? 500 : -20, name: firstPage ? "Fund purchase" : "Dividend", type: firstPage ? "buy" : "cash", subtype: firstPage ? "buy" : "dividend", iso_currency_code: "USD" }] });
      }
      assert.fail(`Unexpected endpoint ${path}`);
    },
  });
  try {
    const link = await service.createLinkToken({ mode: "investments" });
    assert.equal(link.mode, "investments");
    assert.deepEqual(requests[0].body.products, ["investments"]);
    assert.equal(requests[0].body.transactions, undefined);
    const result = await service.exchangePublicToken("public-investment-fixture");
    assert.equal(result.transactionState, "investment_only");
    assert.equal(result.warning, null);
    const institution = service.getSetupStatus().dataCoverage.institutions[0];
    assert.equal(institution.tokenState, "stored");
    assert.equal(institution.investmentTransactionCount, 2);
    assert.equal(institution.investmentState, "ready");
    assert.equal(service.getInvestmentActivity(0, 1).entries[0].amount, -500);
    assert.equal(service.getInvestmentActivity(1, 1).entries[0].amount, 20);
    assert.equal(service.getSnapshot().moneyFlow.externalIncome, 0);
    assert.equal(service.getSnapshot().moneyFlow.actualSpending, 0);
    assert.equal(service.getSnapshot().moneyFlow.investmentContributions, 0);
    const encrypted = service.db.prepare("SELECT encrypted_access_token FROM institutions").get().encrypted_access_token;
    await service.createLinkToken({ mode: "update", institutionId: institution.id });
    const update = requests.filter(r => r.path === "/link/token/create").at(-1);
    assert.equal(update.body.access_token, "access-investment-fixture");
    assert.equal(update.body.products, undefined);
    assert.equal(update.body.transactions, undefined);
    await service.completeLinkUpdate(institution.id);
    assert.equal(requests.filter(r => r.path === "/item/public_token/exchange").length, 1);
    assert.equal(service.db.prepare("SELECT encrypted_access_token FROM institutions").get().encrypted_access_token, encrypted);
    assert.equal(service.getInvestmentActivity().total, 2);
    failHistory = true;
    const failed = await service.syncInstitution(institution.id);
    assert.equal(failed.warning.code, "PRODUCT_NOT_READY");
    assert.equal(service.getInvestmentActivity().total, 2);
    assert.equal(requests.some(r => r.path.startsWith("/transactions/")), false);
  } finally {
    service.close();
  }
  try {
    renameSync(keyPath, resolve(directory, "original.key"));
    assert.throws(() => new LocalFinanceService({ env: testEnvironment(), databasePath: dbPath, keyPath, now: () => fixedNow }), /token key is missing/);
    renameSync(resolve(directory, "original.key"), keyPath);
    const reopened = new LocalFinanceService({ env: testEnvironment(), databasePath: dbPath, keyPath, now: () => fixedNow });
    try { assert.equal(reopened.getSetupStatus().dataCoverage.institutions[0].tokenState, "stored"); }
    finally { reopened.close(); }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("monthly plans persist in the private vault and the timeline can page beyond ten observations", () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-plans-timeline-"));
  const options = { env: testEnvironment(), databasePath: resolve(directory, "finance.db"), keyPath: resolve(directory, "token.key"), now: () => fixedNow };
  let service = new LocalFinanceService(options);
  const plan = [{ id: "rent", label: "Rent", category: "Housing", amount: 1234.567, dueDay: 28, kind: "fixed" }];
  try {
    assert.equal(service.getMonthlyPlan("2027-02").items, null);
    assert.equal(service.saveMonthlyPlan("2027-02", plan).items[0].amount, 1234.57);
    assert.throws(() => service.saveMonthlyPlan("2027-02", [{ ...plan[0], dueDay: 29 }]), /day within the month/);
    assert.throws(() => service.saveMonthlyPlan("2027-02", [...plan, ...plan]), /unique ID/);
    service.importManualTransactions({ institutionName: "Example Bank", accountName: "Checking", accountType: "checking", fileName: "example.csv", transactions: Array.from({ length: 25 }, (_, i) => ({ date: `2026-07-${String(i + 1).padStart(2, "0")}`, description: `Example purchase ${i}`, amount: -10, category: "Shopping", sourceId: `txn-${i}` })) });
    service.importPayrollStatements({ fileName: "example-pay.csv", statements: [payrollStatement()] });
    const transactions = service.reconcileTransfers(service.getTransactionRows());
    const first = service.buildTimeline(transactions, 0, 10);
    const second = service.buildTimeline(transactions, 10, 20);
    assert.equal(first.total, 26);
    assert.equal(first.events.length, 10);
    assert.equal(second.events.length, 16);
    assert.equal(new Set([...first.events, ...second.events].map(row => row.id)).size, 26);
    assert.equal([...first.events, ...second.events].filter(row => row.type === "payroll").length, 1);
    service.close();
    service = new LocalFinanceService(options);
    assert.equal(service.getMonthlyPlan("2027-02").items[0].amount, 1234.57);
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("transaction sync keeps changes and cursor atomic when a later page fails or is invalidated", async () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-atomic-sync-"));
  const cursors = [];
  let fail = true;
  let invalidated = false;
  const service = new LocalFinanceService({
    env: testEnvironment(), databasePath: resolve(directory, "finance.db"), keyPath: resolve(directory, "token.key"), now: () => fixedNow,
    fetchImpl: async (url, options) => {
      assert.equal(new URL(url).pathname, "/transactions/sync");
      const { cursor } = JSON.parse(options.body);
      cursors.push(cursor);
      const row = (id) => ({ transaction_id: id, account_id: "bank-a", name: "Example purchase", amount: 20, date: "2026-07-10" });
      if (cursor === "original") return Response.json({ added: [row(invalidated ? "final-first" : "discard-first")], modified: [], removed: [], has_more: true, next_cursor: "next" });
      if (fail) return Response.json({ error_code: "INSTITUTION_DOWN", error_message: "Temporary failure" }, { status: 400 });
      if (!invalidated) { invalidated = true; return Response.json({ error_code: "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION", error_message: "Restart" }, { status: 400 }); }
      return Response.json({ added: [row("final-second")], modified: [], removed: [], has_more: false, next_cursor: "complete" });
    },
  });
  try {
    service.db.prepare("INSERT INTO institutions (id, plaid_item_id, name, encrypted_access_token, transactions_cursor, created_at) VALUES (?, ?, ?, ?, ?, ?)").run("bank-i", "item", "Example Bank", service.encryptToken("access-fixture"), "original", fixedNow.toISOString());
    service.db.prepare("INSERT INTO accounts (id, institution_id, name, type, subtype, currency) VALUES (?, ?, ?, ?, ?, ?)").run("bank-a", "bank-i", "Checking", "depository", "checking", "USD");
    const item = service.db.prepare("SELECT * FROM institutions WHERE id = ?").get("bank-i");
    await assert.rejects(() => service.syncTransactions(item, "access-fixture"), /Temporary failure/);
    assert.equal(service.db.prepare("SELECT COUNT(*) AS count FROM transactions").get().count, 0);
    assert.equal(service.db.prepare("SELECT transactions_cursor FROM institutions").get().transactions_cursor, "original");
    fail = false;
    await service.syncTransactions(item, "access-fixture");
    assert.deepEqual(cursors, ["original", "next", "original", "next", "original", "next"]);
    assert.deepEqual(service.db.prepare("SELECT id FROM transactions ORDER BY id").all().map(row => row.id), ["final-first", "final-second"]);
    assert.equal(service.db.prepare("SELECT transactions_cursor FROM institutions").get().transactions_cursor, "complete");
  } finally { service.close(); rmSync(directory, { recursive: true, force: true }); }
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

test("a Plaid item can finish account sync while transaction history is still preparing", async () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-waiting-"));
  const requests = [];
  const service = new LocalFinanceService({
    env: testEnvironment(),
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
    fetchImpl: async (url, options) => {
      const path = new URL(url).pathname;
      requests.push(path);
      const body = JSON.parse(options.body);
      assert.equal(body.client_id, "sandbox-client");
      assert.equal(body.secret, "sandbox-secret");
      if (path === "/item/public_token/exchange") {
        return Response.json({ access_token: "access-waiting", item_id: "item-waiting" });
      }
      if (path === "/item/get") {
        return Response.json({
          item: {
            institution_id: "ins_waiting",
            status: { transactions: { last_successful_update: null } },
          },
        });
      }
      if (path === "/institutions/get_by_id") {
        return Response.json({ institution: { name: "History Preparing Bank" } });
      }
      if (path === "/accounts/get") {
        return Response.json({
          accounts: [{
            account_id: "checking-waiting",
            name: "Checking",
            mask: "5555",
            type: "depository",
            subtype: "checking",
            balances: { current: 1200, available: 1150, iso_currency_code: "USD" },
          }],
        });
      }
      if (path === "/transactions/sync") {
        return Response.json({
          error_type: "PRODUCT_ERROR",
          error_code: "PRODUCT_NOT_READY",
          error_message: "Initial transaction history is still being prepared.",
          request_id: "request-waiting",
        }, { status: 400 });
      }
      if (path === "/transactions/refresh") {
        return Response.json({ request_id: "request-refresh" });
      }
      if (path === "/transactions/recurring/get") {
        return Response.json({ outflow_streams: [] });
      }
      if (path === "/investments/holdings/get") {
        return Response.json({ holdings: [], securities: [] });
      }
      return Response.json({ error_message: `Missing fixture for ${path}` }, { status: 404 });
    },
  });
  service.scheduleTransactionCatchup = () => {};

  try {
    const result = await service.exchangePublicToken("public-waiting");
    const status = service.getSetupStatus();
    const diagnostics = service.getTransactionDiagnostics();

    assert.equal(result.transactionState, "waiting");
    assert.equal(result.transactionCount, 0);
    assert.equal(result.warning.code, "PRODUCT_NOT_READY");
    assert.equal(status.connectedAccounts, 1);
    assert.equal(status.partialSyncs, 1);
    assert.equal(status.failedSyncs, 0);
    assert.equal(status.dataCoverage.storedTransactions, 0);
    assert.equal(diagnostics.institutions[0].state, "waiting");
    assert.equal(diagnostics.institutions[0].errorCode, "PRODUCT_NOT_READY");
    assert.match(diagnostics.institutions[0].recommendedAction, /still preparing history/i);

    const refreshed = await service.refreshTransactions();
    assert.equal(refreshed.requested, 1);
    assert.equal(refreshed.failed, 0);
    assert.equal(service.getTransactionDiagnostics().institutions[0].state, "refreshing");
    assert.ok(requests.includes("/transactions/refresh"));
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("manual CSV rows create a local institution and remain idempotent on re-import", () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-manual-"));
  const service = new LocalFinanceService({
    env: { FINANCE_OS_AUTO_SYNC: "false", FINANCE_OS_TIME_ZONE: "UTC" },
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
  });
  const statement = {
    institutionName: "CSV Community Bank",
    accountName: "Primary Checking",
    accountType: "checking",
    accountMask: "7788",
    currentBalance: 4200,
    fileName: "checking-july.csv",
    transactions: [
      {
        date: "2026-07-01",
        description: "Example Payroll",
        amount: 2500,
        category: "Income",
        sourceId: "pay-001",
      },
      {
        date: "2026-07-02",
        description: "Chipotle",
        amount: -24.75,
        category: "Dining",
        sourceId: "food-001",
      },
      {
        date: "2026-07-03",
        description: "Electric Utility",
        amount: -110,
        category: "Bills",
      },
    ],
  };

  try {
    const first = service.importManualTransactions(statement);
    const second = service.importManualTransactions(statement);
    const diagnostics = service.getTransactionDiagnostics();
    const snapshot = service.getSnapshot();
    const calendar = service.getCalendarMonth("2026-07");
    const status = service.getSetupStatus();

    assert.equal(first.imported, 3);
    assert.equal(first.duplicates, 0);
    assert.equal(second.imported, 0);
    assert.equal(second.duplicates, 3);
    assert.equal(second.transactionCount, 3);
    assert.equal(diagnostics.storedTransactions, 3);
    assert.equal(diagnostics.institutions[0].source, "manual");
    assert.equal(diagnostics.institutions[0].state, "manual");
    assert.equal(diagnostics.institutions[0].transactionCount, 3);
    assert.equal(status.dataMode, "local-live");
    assert.equal(status.connectedInstitutions, 1);
    assert.equal(status.connectedAccounts, 1);
    assert.equal(snapshot.accounts[0].balance, 4200);
    assert.equal(snapshot.transactions.length, 3);
    assert.ok(snapshot.transactions.every((transaction) => transaction.source === "manual"));
    assert.equal(snapshot.metrics.find((item) => item.id === "income").value, 2500);
    assert.equal(snapshot.metrics.find((item) => item.id === "spending").value, 134.75);
    assert.equal(calendar.transactions.length, 3);
    assert.equal(calendar.days.find((day) => day.date === "2026-07-02").spending, 24.75);
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("payroll imports match bank net pay once, route direct investments, and can be undone", () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-payroll-"));
  const service = new LocalFinanceService({
    env: { FINANCE_OS_AUTO_SYNC: "false", FINANCE_OS_TIME_ZONE: "UTC" },
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
  });

  try {
    service.importManualTransactions({
      institutionName: "Example Bank",
      accountName: "Checking",
      accountType: "checking",
      fileName: "checking.csv",
      transactions: [{
        date: "2026-07-16",
        description: "Example Employer Payroll",
        amount: 2390,
        category: "Income",
        sourceId: "payroll-deposit-1",
      }],
    });
    const first = service.importPayrollStatements({
      fileName: "payroll.csv",
      statements: [payrollStatement()],
    });
    const second = service.importPayrollStatements({
      fileName: "payroll-copy.csv",
      statements: [payrollStatement()],
    });
    const snapshot = service.getSnapshot();
    const flow = snapshot.moneyFlow;

    assert.equal(first.imported, 1);
    assert.equal(first.duplicates, 0);
    assert.equal(second.imported, 0);
    assert.equal(second.duplicates, 1);
    assert.equal(snapshot.payroll.statementCount, 1);
    assert.equal(flow.externalIncome, 2390);
    assert.equal(flow.payroll.matchedNetPayCount, 1);
    assert.equal(flow.payroll.unmatchedNetPayCount, 0);
    assert.equal(flow.payroll.grossPay, 5000);
    assert.equal(flow.directPayrollInvestments, 2050);
    assert.equal(flow.investmentContributionSource, "payroll");
    assert.equal(flow.wealthAdded, 4440);
    assert.equal(
      flow.investmentDestinations.find((item) => item.accountType === "401(k)").amount,
      1500,
    );
    assert.equal(
      flow.investmentDestinations.find((item) => item.accountType === "HSA").amount,
      150,
    );
    assert.equal(service.getDataCoverage().payrollStatementCount, 1);

    const firstUndo = service.deletePayrollImport(first.batchId);
    assert.equal(firstUndo.removedStatements, 0);
    assert.equal(service.getPayrollSummary().statementCount, 1);
    const secondUndo = service.deletePayrollImport(second.batchId);
    assert.equal(secondUndo.removedStatements, 1);
    assert.equal(service.getPayrollSummary().statementCount, 0);
    assert.equal(service.getSnapshot().moneyFlow.directPayrollInvestments, 0);

    assert.throws(
      () => service.importPayrollStatements({
        fileName: "broken.csv",
        statements: [payrollStatement({ net_pay: 999 })],
      }),
      /net pay differs by more than five cents/i,
    );
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("sync all continues after one institution fails", async () => {
  const directory = mkdtempSync(resolve(tmpdir(), "finance-os-multi-sync-"));
  const service = new LocalFinanceService({
    env: testEnvironment(),
    databasePath: resolve(directory, "finance.db"),
    keyPath: resolve(directory, "token.key"),
    now: () => fixedNow,
  });
  const insert = service.db.prepare(`
    INSERT INTO institutions (
      id, plaid_item_id, name, encrypted_access_token, source, created_at
    ) VALUES (?, ?, ?, ?, 'plaid', ?)
  `);
  insert.run("bank-failing", "item-failing", "Failing Bank", service.encryptToken("token-failing"), "2026-07-29T10:00:00.000Z");
  insert.run("bank-ready", "item-ready", "Ready Bank", service.encryptToken("token-ready"), "2026-07-29T11:00:00.000Z");
  const attempted = [];
  service.syncInstitution = async (institutionId) => {
    attempted.push(institutionId);
    if (institutionId === "bank-failing") {
      throw Object.assign(new Error("Login required"), {
        plaidErrorCode: "ITEM_LOGIN_REQUIRED",
      });
    }
    return {
      institutions: 1,
      added: 7,
      modified: 2,
      removed: 1,
      warning: null,
    };
  };

  try {
    const result = await service.syncAll();
    assert.deepEqual(attempted, ["bank-failing", "bank-ready"]);
    assert.equal(result.institutions, 2);
    assert.equal(result.succeededInstitutions, 1);
    assert.equal(result.failedInstitutions, 1);
    assert.equal(result.added, 7);
    assert.equal(result.modified, 2);
    assert.equal(result.removed, 1);
    assert.deepEqual(result.failures, [{
      institution: "Failing Bank",
      code: "ITEM_LOGIN_REQUIRED",
      message: "Login required",
    }]);
  } finally {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
