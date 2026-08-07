import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const CATEGORY_COLORS = {
  Housing: "#168467",
  Dining: "#2d6f9f",
  Travel: "#d8893b",
  Shopping: "#8a62a5",
  Groceries: "#4b9c7f",
  Transportation: "#637b93",
  Bills: "#b8c1c7",
  Entertainment: "#d06a75",
  Health: "#6d8f5f",
  Education: "#8d7755",
  Other: "#87939f",
};

const INCOME_COLORS = [
  "#3f8587",
  "#57a0a1",
  "#78b8b7",
  "#2d6f9f",
  "#6f8fa6",
  "#8aa7b5",
];

const PLAID_HOSTS = {
  sandbox: "https://sandbox.plaid.com",
  development: "https://development.plaid.com",
  production: "https://production.plaid.com",
};

const REAL_DATA_ACKNOWLEDGEMENT = "I_UNDERSTAND";
const MAX_TRANSACTION_HISTORY_DAYS = 730;

class FinanceApiError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.name = "FinanceApiError";
    this.status = status;
    Object.assign(this, details);
  }
}

function numberFrom(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function booleanFrom(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function localPath(root, configuredPath, fallback) {
  const selected = configuredPath || fallback;
  return isAbsolute(selected) ? selected : resolve(root, selected);
}

function connectionModeFrom(env) {
  const selected = String(env.FINANCE_OS_DATA_MODE || "").toLowerCase();
  if (["real", "live", "production"].includes(selected)) return "real";
  if (["sandbox", "test"].includes(selected)) return "sandbox";
  return String(env.PLAID_ENVIRONMENT || "sandbox").toLowerCase() === "production"
    ? "real"
    : "sandbox";
}

function inclusiveDateSpan(start, end) {
  if (!start || !end) return 0;
  return Math.max(
    1,
    Math.floor((parseDate(end).getTime() - parseDate(start).getTime()) / 86_400_000) + 1,
  );
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function startOfMonth(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function addMonths(date, months) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function parseDate(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDate(value, options) {
  const date = typeof value === "string" ? parseDate(value) : value;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    ...options,
  }).format(date);
}

function formatTimestamp(value, timeZone = "UTC") {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    }).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(new Date(value));
  }
}

function humanize(value) {
  if (!value) return "Other";
  return String(value)
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function humanizeCategory(value) {
  const category = String(value || "OTHER").toUpperCase();
  if (category.includes("RENT") || category.includes("HOME")) return "Housing";
  if (category.includes("GROCER")) return "Groceries";
  if (category.includes("FOOD") || category.includes("DINING")) return "Dining";
  if (category.includes("TRAVEL")) return "Travel";
  if (
    category.includes("GENERAL_MERCHANDISE") ||
    category.includes("SHOPPING")
  ) {
    return "Shopping";
  }
  if (category.includes("TRANSPORT")) return "Transportation";
  if (category.includes("UTILITY") || category.includes("BILL")) return "Bills";
  if (category.includes("ENTERTAINMENT")) return "Entertainment";
  if (category.includes("MEDICAL") || category.includes("HEALTH")) return "Health";
  if (category.includes("EDUCATION")) return "Education";
  if (category.includes("INCOME")) return "Income";
  if (category.includes("TRANSFER")) return "Transfer";
  return humanize(category);
}

function normalizeCategoryForStorage(value, description = "") {
  const raw = String(value || "").trim();
  const evidence = `${raw} ${description}`.toUpperCase();
  if (evidence.includes("PAYROLL") || evidence.includes("INCOME") || evidence.includes("SALARY")) {
    return "INCOME";
  }
  if (evidence.includes("TRANSFER") || evidence.includes("PAYMENT") || evidence.includes("INVEST")) {
    return "TRANSFER";
  }
  if (evidence.includes("RENT") || evidence.includes("MORTGAGE") || evidence.includes("HOUSING")) {
    return "RENT_AND_UTILITIES";
  }
  if (evidence.includes("GROCER")) return "FOOD_AND_DRINK_GROCERIES";
  if (evidence.includes("DINING") || evidence.includes("RESTAURANT") || evidence.includes("FOOD")) {
    return "FOOD_AND_DRINK";
  }
  if (evidence.includes("TRAVEL") || evidence.includes("AIRLINE") || evidence.includes("HOTEL")) {
    return "TRAVEL";
  }
  if (evidence.includes("SHOPPING") || evidence.includes("MERCHANDISE")) {
    return "GENERAL_MERCHANDISE";
  }
  if (evidence.includes("TRANSPORT") || evidence.includes("UBER") || evidence.includes("LYFT")) {
    return "TRANSPORTATION";
  }
  if (evidence.includes("UTILITY") || evidence.includes("BILL")) return "BILLS";
  if (evidence.includes("ENTERTAINMENT")) return "ENTERTAINMENT";
  if (evidence.includes("MEDICAL") || evidence.includes("HEALTH")) return "MEDICAL";
  if (evidence.includes("EDUCATION")) return "EDUCATION";
  if (!raw) return "OTHER";
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "OTHER";
}

function transactionStateFrom(errorCode, storedTransactions, lastSuccessfulUpdate) {
  const code = String(errorCode || "").toUpperCase();
  if (["ITEM_LOGIN_REQUIRED", "ITEM_LOCKED", "USER_SETUP_REQUIRED"].includes(code)) {
    return "needs_attention";
  }
  if (["PRODUCTS_NOT_SUPPORTED", "PRODUCT_NOT_SUPPORTED", "INVALID_PRODUCT"].includes(code)) {
    return "unavailable";
  }
  if (code && storedTransactions > 0) return "ready_stale";
  if (["PRODUCT_NOT_READY", "TRANSACTIONS_NOT_READY"].includes(code)) return "waiting";
  if (code) return "error";
  if (storedTransactions > 0) return "ready";
  return lastSuccessfulUpdate ? "ready_empty" : "waiting";
}

function transactionWarning(state, institutionName, error = null) {
  if (error) {
    return {
      institution: institutionName,
      code: error.plaidErrorCode || "PLAID_TRANSACTION_ERROR",
      message: error.message,
    };
  }
  if (state === "waiting") {
    return {
      institution: institutionName,
      code: "HISTORY_PREPARING",
      message: "Plaid is still preparing initial transaction history.",
    };
  }
  if (state === "ready_empty") {
    return {
      institution: institutionName,
      code: "NO_SUPPORTED_TRANSACTIONS",
      message: "Plaid completed the update without returning supported transaction rows.",
    };
  }
  if (state === "investment_only") {
    return {
      institution: institutionName,
      code: "INVESTMENT_TRANSACTIONS_SEPARATE",
      message: "Standard Plaid Transactions does not include investment activity.",
    };
  }
  return null;
}

function accountType(row) {
  const type = String(row.type || "").toLowerCase();
  const subtype = String(row.subtype || "").toLowerCase();
  if (type === "credit") return "Credit card";
  if (type === "loan") return "Loan";
  if (subtype === "checking") return "Checking";
  if (subtype === "savings") return "Savings";
  if (subtype === "401k" || subtype === "401a" || subtype === "403b") {
    return "401(k)";
  }
  if (subtype === "hsa") return "HSA";
  if (subtype === "roth" || subtype === "roth_ira") return "Roth IRA";
  if (type === "investment") return "Brokerage";
  return "Other";
}

function isCash(row) {
  return String(row.type).toLowerCase() === "depository";
}

function isInvestment(row) {
  return String(row.type).toLowerCase() === "investment";
}

function isCredit(row) {
  return String(row.type).toLowerCase() === "credit";
}

function isLoan(row) {
  return String(row.type).toLowerCase() === "loan";
}

function isTransfer(row) {
  if (row.reconciled_transfer) return true;
  return String(row.category_primary || "")
    .toUpperCase()
    .includes("TRANSFER");
}

function isIncome(row) {
  if (numberFrom(row.amount) <= 0 || isTransfer(row)) return false;
  const evidence = [
    row.category_primary,
    row.category_detailed,
    row.name,
    row.merchant_name,
  ]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
  return evidence.includes("INCOME") || evidence.includes("PAYROLL");
}

function isSpending(row) {
  return numberFrom(row.amount) < 0 && !isTransfer(row);
}

function percentChange(current, previous) {
  if (!previous) return 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function metric(id, label, value, change, lowerIsBetter = false) {
  const favorable = lowerIsBetter ? change <= 0 : change >= 0;
  return {
    id,
    label,
    value: Math.round(value * 100) / 100,
    change: Math.round(change * 100) / 100,
    direction: Math.abs(change) < 0.005
      ? "neutral"
      : favorable
        ? "positive"
        : "negative",
  };
}

function futureValue(principal, monthlyContribution, years, annualRate) {
  const monthlyRate = annualRate / 12;
  const months = years * 12;
  const compoundFactor = Math.pow(1 + monthlyRate, months);
  const principalValue = principal * compoundFactor;
  const contributionValue =
    monthlyRate === 0
      ? monthlyContribution * months
      : monthlyContribution * ((compoundFactor - 1) / monthlyRate);
  return Math.round(principalValue + contributionValue);
}

function buildInvestmentProjection(startingValue, monthlyContribution, years = 10) {
  return Array.from({ length: years + 1 }, (_, year) => ({
    year,
    label: year === 0 ? "Today" : `${year}Y`,
    contributions: Math.round(startingValue + monthlyContribution * year * 12),
    conservative: futureValue(startingValue, monthlyContribution, year, 0.03),
    expected: futureValue(startingValue, monthlyContribution, year, 0.07),
    aggressive: futureValue(startingValue, monthlyContribution, year, 0.1),
  }));
}

function jsonResponse(response, status, body) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 10_000_000) {
      throw new FinanceApiError(413, "The request is too large.");
    }
  }
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw new FinanceApiError(400, "The request body must be valid JSON.");
  }
}

export class LocalFinanceService {
  constructor(options = {}) {
    this.env = options.env ?? process.env;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date());
    this.root = options.root ?? process.cwd();
    this.timeZone = this.env.FINANCE_OS_TIME_ZONE || "America/Los_Angeles";
    this.connectionMode = connectionModeFrom(this.env);
    const realDataMode = this.connectionMode === "real";
    this.databasePath =
      options.databasePath ??
      localPath(
        this.root,
        realDataMode
          ? this.env.FINANCE_OS_REAL_DATABASE_PATH
          : this.env.FINANCE_OS_SANDBOX_DATABASE_PATH ||
              this.env.FINANCE_OS_DATABASE_PATH,
        realDataMode
          ? ".finance-os/real/finance-os.db"
          : ".finance-os/finance-os.db",
      );
    this.keyPath =
      options.keyPath ??
      localPath(
        this.root,
        realDataMode
          ? this.env.FINANCE_OS_REAL_ENCRYPTION_KEY_PATH
          : this.env.FINANCE_OS_SANDBOX_ENCRYPTION_KEY_PATH ||
              this.env.FINANCE_OS_ENCRYPTION_KEY_PATH,
        realDataMode
          ? ".finance-os/real/token.key"
          : ".finance-os/token.key",
      );

    if (this.databasePath !== ":memory:") {
      mkdirSync(dirname(this.databasePath), { recursive: true });
    }
    this.db = options.database ?? new DatabaseSync(this.databasePath);
    this.encryptionKey =
      options.encryptionKey ?? this.loadOrCreateEncryptionKey();
    this.scheduler = null;
    this.initializeDatabase();
  }

  get plaidEnvironment() {
    return this.connectionMode === "real" ? "production" : "sandbox";
  }

  get plaidSecret() {
    if (this.connectionMode === "real") {
      return String(
        this.env.PLAID_PRODUCTION_SECRET ||
          (String(this.env.PLAID_ENVIRONMENT || "").toLowerCase() === "production"
            ? this.env.PLAID_SECRET
            : "") ||
          "",
      ).trim();
    }
    return String(
      this.env.PLAID_SANDBOX_SECRET || this.env.PLAID_SECRET || "",
    ).trim();
  }

  get plaidRedirectUri() {
    return String(this.env.PLAID_REDIRECT_URI || "").trim();
  }

  get transactionHistoryDays() {
    return Math.min(
      MAX_TRANSACTION_HISTORY_DAYS,
      Math.max(
        30,
        Math.round(
          numberFrom(
            this.env.FINANCE_OS_TRANSACTION_HISTORY_DAYS,
            MAX_TRANSACTION_HISTORY_DAYS,
          ),
        ),
      ),
    );
  }

  get realDataAcknowledged() {
    return (
      this.connectionMode !== "real" ||
      String(this.env.FINANCE_OS_REAL_DATA_ACK || "").trim() ===
        REAL_DATA_ACKNOWLEDGEMENT
    );
  }

  get plaidConfigured() {
    return Boolean(
      String(this.env.PLAID_CLIENT_ID || "").trim() &&
        this.plaidSecret &&
        this.realDataAcknowledged,
    );
  }

  loadOrCreateEncryptionKey() {
    mkdirSync(dirname(this.keyPath), { recursive: true });
    if (!existsSync(this.keyPath)) {
      const key = randomBytes(32);
      try {
        writeFileSync(this.keyPath, key.toString("base64"), {
          encoding: "utf8",
          flag: "wx",
          mode: 0o600,
        });
      } catch (error) {
        if (error?.code !== "EEXIST") throw error;
      }
    }
    try {
      chmodSync(this.keyPath, 0o600);
    } catch {
      // Windows does not use POSIX file modes. The file remains user-local.
    }
    const key = Buffer.from(readFileSync(this.keyPath, "utf8").trim(), "base64");
    if (key.length !== 32) {
      throw new Error("The local Finance OS encryption key is invalid.");
    }
    return key;
  }

  initializeDatabase() {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS institutions (
        id TEXT PRIMARY KEY,
        plaid_item_id TEXT NOT NULL UNIQUE,
        plaid_institution_id TEXT,
        name TEXT NOT NULL,
        encrypted_access_token TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'plaid',
        requested_history_days INTEGER,
        transactions_cursor TEXT,
        transaction_sync_state TEXT NOT NULL DEFAULT 'not_started',
        transaction_last_attempt_at TEXT,
        transaction_last_successful_update TEXT,
        transaction_error_code TEXT,
        transaction_error TEXT,
        last_synced_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        official_name TEXT,
        mask TEXT,
        type TEXT NOT NULL,
        subtype TEXT NOT NULL,
        current_balance REAL NOT NULL DEFAULT 0,
        available_balance REAL,
        credit_limit REAL,
        currency TEXT NOT NULL DEFAULT 'USD',
        last_synced_at TEXT
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        merchant_name TEXT,
        amount REAL NOT NULL,
        category_primary TEXT NOT NULL DEFAULT 'OTHER',
        category_detailed TEXT,
        payment_channel TEXT,
        date TEXT NOT NULL,
        pending INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recurring_transactions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        merchant_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Recurring',
        amount REAL NOT NULL DEFAULT 0,
        cadence TEXT NOT NULL DEFAULT 'MONTHLY',
        next_expected_date TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS holdings (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        security_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        name TEXT NOT NULL,
        value REAL NOT NULL DEFAULT 0,
        gain REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS balance_snapshots (
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        snapshot_date TEXT NOT NULL,
        current_balance REAL NOT NULL,
        available_balance REAL,
        recorded_at TEXT NOT NULL,
        PRIMARY KEY (account_id, snapshot_date)
      );

      CREATE TABLE IF NOT EXISTS sync_history (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        status TEXT NOT NULL,
        added INTEGER NOT NULL DEFAULT 0,
        modified INTEGER NOT NULL DEFAULT 0,
        removed INTEGER NOT NULL DEFAULT 0,
        error TEXT
      );

      CREATE TABLE IF NOT EXISTS manual_imports (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        file_name TEXT,
        row_count INTEGER NOT NULL,
        imported_count INTEGER NOT NULL,
        duplicate_count INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS ix_accounts_institution
        ON accounts(institution_id);
      CREATE INDEX IF NOT EXISTS ix_transactions_account_date
        ON transactions(account_id, date DESC);
      CREATE INDEX IF NOT EXISTS ix_transactions_merchant
        ON transactions(merchant_name);
      CREATE INDEX IF NOT EXISTS ix_snapshots_date
        ON balance_snapshots(snapshot_date);
      CREATE INDEX IF NOT EXISTS ix_sync_history_completed
        ON sync_history(completed_at DESC);
      CREATE INDEX IF NOT EXISTS ix_manual_imports_created
        ON manual_imports(created_at DESC);
    `);

    const institutionColumns = new Set(
      this.db
        .prepare("PRAGMA table_info(institutions)")
        .all()
        .map((column) => column.name),
    );
    const institutionMigrations = [
      ["requested_history_days", "INTEGER"],
      ["source", "TEXT NOT NULL DEFAULT 'plaid'"],
      ["transaction_sync_state", "TEXT NOT NULL DEFAULT 'not_started'"],
      ["transaction_last_attempt_at", "TEXT"],
      ["transaction_last_successful_update", "TEXT"],
      ["transaction_error_code", "TEXT"],
      ["transaction_error", "TEXT"],
    ];
    for (const [column, definition] of institutionMigrations) {
      if (!institutionColumns.has(column)) {
        this.db.exec(`ALTER TABLE institutions ADD COLUMN ${column} ${definition}`);
      }
    }

    const storedMode = this.db
      .prepare("SELECT value FROM local_metadata WHERE key = 'connection_mode'")
      .get()?.value;
    if (storedMode && storedMode !== this.connectionMode) {
      this.db.close();
      throw new Error(
        `This database belongs to Finance OS ${storedMode} mode and cannot be opened in ${this.connectionMode} mode.`,
      );
    }
    this.db
      .prepare(`
        INSERT INTO local_metadata (key, value)
        VALUES ('connection_mode', ?)
        ON CONFLICT(key) DO NOTHING
      `)
      .run(this.connectionMode);
  }

  encryptToken(value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.encryptionKey, iv);
    const ciphertext = Buffer.concat([
      cipher.update(value, "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return [
      "v1",
      iv.toString("base64url"),
      tag.toString("base64url"),
      ciphertext.toString("base64url"),
    ].join(".");
  }

  decryptToken(value) {
    const [version, iv, tag, ciphertext] = String(value).split(".");
    if (version !== "v1" || !iv || !tag || !ciphertext) {
      throw new Error("The stored Plaid token cannot be decrypted.");
    }
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.encryptionKey,
      Buffer.from(iv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  }

  async plaidPost(path, payload) {
    if (!this.plaidConfigured) {
      const message =
        this.connectionMode === "real" && !this.realDataAcknowledged
          ? `Real-data mode is locked. Set FINANCE_OS_REAL_DATA_ACK=${REAL_DATA_ACKNOWLEDGEMENT} after reviewing the local security checklist.`
          : `Plaid ${this.plaidEnvironment} credentials are not configured in .env.local.`;
      throw new FinanceApiError(
        503,
        message,
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    timeout.unref?.();
    let response;
    try {
      response = await this.fetchImpl(`${PLAID_HOSTS[this.plaidEnvironment]}${path}`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          client_id: this.env.PLAID_CLIENT_ID,
          secret: this.plaidSecret,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new FinanceApiError(504, "Plaid took too long to respond.");
      }
      throw new FinanceApiError(502, "Plaid could not be reached.");
    } finally {
      clearTimeout(timeout);
    }

    let body;
    try {
      body = await response.json();
    } catch {
      body = {};
    }
    if (!response.ok) {
      const code = body.error_code ? ` (${body.error_code})` : "";
      const message =
        typeof body.error_message === "string"
          ? body.error_message
          : "Plaid rejected the request.";
      throw new FinanceApiError(
        response.status >= 500 ? 502 : 400,
        `${message}${code}`,
        {
          plaidErrorCode: body.error_code || null,
          plaidErrorType: body.error_type || null,
          plaidRequestId: body.request_id || null,
        },
      );
    }
    return body;
  }

  async createLinkToken() {
    const payload = {
      user: { client_user_id: "finance-os-local-user" },
      client_name: "Finance OS",
      products: ["transactions"],
      optional_products: ["investments"],
      transactions: { days_requested: this.transactionHistoryDays },
      country_codes: ["US"],
      language: "en",
    };
    if (this.plaidRedirectUri) {
      payload.redirect_uri = this.plaidRedirectUri;
    }
    const response = await this.plaidPost("/link/token/create", payload);
    if (!response.link_token) {
      throw new FinanceApiError(502, "Plaid did not return a Link token.");
    }
    return {
      linkToken: response.link_token,
      connectionMode: this.connectionMode,
      oauthConfigured: Boolean(this.plaidRedirectUri),
      requestedHistoryDays: this.transactionHistoryDays,
    };
  }

  async exchangePublicToken(publicToken) {
    if (!publicToken || typeof publicToken !== "string") {
      throw new FinanceApiError(400, "A Plaid public token is required.");
    }

    const exchange = await this.plaidPost("/item/public_token/exchange", {
      public_token: publicToken,
    });
    if (!exchange.access_token || !exchange.item_id) {
      throw new FinanceApiError(502, "Plaid did not return an access token.");
    }

    const itemResponse = await this.plaidPost("/item/get", {
      access_token: exchange.access_token,
    });
    const institutionId = itemResponse.item?.institution_id ?? null;
    let institutionName = "Connected institution";
    if (institutionId) {
      const institutionResponse = await this.plaidPost("/institutions/get_by_id", {
        institution_id: institutionId,
        country_codes: ["US"],
      });
      institutionName =
        institutionResponse.institution?.name || institutionName;
    }

    const existing = this.db
      .prepare("SELECT id FROM institutions WHERE plaid_item_id = ?")
      .get(exchange.item_id);
    const id = existing?.id ?? randomUUID();
    const createdAt = this.now().toISOString();
    this.db
      .prepare(`
        INSERT INTO institutions (
          id, plaid_item_id, plaid_institution_id, name,
          encrypted_access_token, source, requested_history_days,
          transaction_sync_state, created_at
        ) VALUES (?, ?, ?, ?, ?, 'plaid', ?, 'initializing', ?)
        ON CONFLICT(plaid_item_id) DO UPDATE SET
          plaid_institution_id = excluded.plaid_institution_id,
          name = excluded.name,
          encrypted_access_token = excluded.encrypted_access_token,
          source = 'plaid',
          requested_history_days = excluded.requested_history_days
      `)
      .run(
        id,
        exchange.item_id,
        institutionId,
        institutionName,
        this.encryptToken(exchange.access_token),
        this.transactionHistoryDays,
        createdAt,
      );

    try {
      return await this.syncInstitution(id);
    } finally {
      // Plaid prepares initial transaction history asynchronously. Queue the
      // catch-up even when the first attempt fails so a saved Item cannot become
      // permanently balance-only.
      this.scheduleTransactionCatchup(id);
    }
  }

  scheduleTransactionCatchup(institutionId, delays = [15_000, 60_000, 180_000, 300_000]) {
    for (const delay of delays) {
      const timer = setTimeout(() => {
        void this.syncInstitution(institutionId).catch((error) =>
          console.error(
            "[Finance OS] Historical transaction catch-up failed:",
            error?.message || error,
          ),
        );
      }, delay);
      timer.unref?.();
    }
  }

  syncAccounts(institutionId, accessToken) {
    return this.plaidPost("/accounts/get", { access_token: accessToken }).then(
      (response) => {
        const now = this.now().toISOString();
        const statement = this.db.prepare(`
          INSERT INTO accounts (
            id, institution_id, name, official_name, mask, type, subtype,
            current_balance, available_balance, credit_limit, currency,
            last_synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            institution_id = excluded.institution_id,
            name = excluded.name,
            official_name = excluded.official_name,
            mask = excluded.mask,
            type = excluded.type,
            subtype = excluded.subtype,
            current_balance = excluded.current_balance,
            available_balance = excluded.available_balance,
            credit_limit = excluded.credit_limit,
            currency = excluded.currency,
            last_synced_at = excluded.last_synced_at
        `);
        this.db.exec("BEGIN");
        try {
          for (const account of response.accounts ?? []) {
            const balances = account.balances ?? {};
            statement.run(
              account.account_id,
              institutionId,
              account.name || "Account",
              account.official_name ?? null,
              account.mask ?? null,
              account.type || "other",
              account.subtype || "other",
              numberFrom(balances.current),
              balances.available == null
                ? null
                : numberFrom(balances.available),
              balances.limit == null ? null : numberFrom(balances.limit),
              balances.iso_currency_code || "USD",
              now,
            );
          }
          this.db.exec("COMMIT");
        } catch (error) {
          this.db.exec("ROLLBACK");
          throw error;
        }
      },
    );
  }

  upsertTransaction(item, accountIds) {
    if (!item.transaction_id || !accountIds.has(item.account_id)) return false;
    const category = item.personal_finance_category ?? {};
    this.db
      .prepare(`
        INSERT INTO transactions (
          id, account_id, name, merchant_name, amount, category_primary,
          category_detailed, payment_channel, date, pending, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          account_id = excluded.account_id,
          name = excluded.name,
          merchant_name = excluded.merchant_name,
          amount = excluded.amount,
          category_primary = excluded.category_primary,
          category_detailed = excluded.category_detailed,
          payment_channel = excluded.payment_channel,
          date = excluded.date,
          pending = excluded.pending,
          updated_at = excluded.updated_at
      `)
      .run(
        item.transaction_id,
        item.account_id,
        item.name || "Transaction",
        item.merchant_name || item.name || "Transaction",
        -numberFrom(item.amount),
        category.primary || "OTHER",
        category.detailed ?? null,
        item.payment_channel ?? null,
        item.date || isoDate(this.now()),
        item.pending ? 1 : 0,
        this.now().toISOString(),
      );
    return true;
  }

  async syncTransactions(institution, accessToken) {
    const accountIds = new Set(
      this.db
        .prepare("SELECT id FROM accounts WHERE institution_id = ?")
        .all(institution.id)
        .map((row) => row.id),
    );
    let cursor = institution.transactions_cursor || null;
    let hasMore = true;
    let pages = 0;
    const totals = { added: 0, modified: 0, removed: 0 };

    while (hasMore) {
      if (++pages > 100) {
        throw new FinanceApiError(502, "Plaid returned too many transaction pages.");
      }
      const payload = { access_token: accessToken, count: 500 };
      if (cursor) payload.cursor = cursor;
      const response = await this.plaidPost("/transactions/sync", payload);

      this.db.exec("BEGIN");
      try {
        for (const item of response.added ?? []) {
          if (this.upsertTransaction(item, accountIds)) totals.added += 1;
        }
        for (const item of response.modified ?? []) {
          if (this.upsertTransaction(item, accountIds)) totals.modified += 1;
        }
        const remove = this.db.prepare("DELETE FROM transactions WHERE id = ?");
        for (const item of response.removed ?? []) {
          const result = remove.run(item.transaction_id);
          totals.removed += Number(result.changes ?? 0);
        }
        this.db.exec("COMMIT");
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }

      cursor = response.next_cursor ?? cursor;
      hasMore = Boolean(response.has_more);
    }

    this.db
      .prepare("UPDATE institutions SET transactions_cursor = ? WHERE id = ?")
      .run(cursor, institution.id);
    return totals;
  }

  async syncRecurring(institutionId, accessToken) {
    let response;
    try {
      response = await this.plaidPost("/transactions/recurring/get", {
        access_token: accessToken,
      });
    } catch {
      console.warn("[Finance OS] Recurring charges are not available for this item.");
      return;
    }

    const accountIds = new Set(
      this.db
        .prepare("SELECT id FROM accounts WHERE institution_id = ?")
        .all(institutionId)
        .map((row) => row.id),
    );
    const now = this.now().toISOString();
    const statement = this.db.prepare(`
      INSERT INTO recurring_transactions (
        id, account_id, merchant_name, category, amount, cadence,
        next_expected_date, active, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        account_id = excluded.account_id,
        merchant_name = excluded.merchant_name,
        category = excluded.category,
        amount = excluded.amount,
        cadence = excluded.cadence,
        next_expected_date = excluded.next_expected_date,
        active = excluded.active,
        updated_at = excluded.updated_at
    `);
    for (const stream of response.outflow_streams ?? []) {
      if (!stream.stream_id || !accountIds.has(stream.account_id)) continue;
      statement.run(
        stream.stream_id,
        stream.account_id,
        stream.merchant_name || stream.description || "Recurring charge",
        humanizeCategory(stream.personal_finance_category?.primary || "Recurring"),
        numberFrom(stream.average_amount?.amount),
        stream.frequency || "MONTHLY",
        stream.predicted_next_date ?? null,
        String(stream.status || "").toUpperCase() === "TOMBSTONED" ? 0 : 1,
        now,
      );
    }
  }

  async syncInvestments(institutionId, accessToken) {
    let response;
    try {
      response = await this.plaidPost("/investments/holdings/get", {
        access_token: accessToken,
      });
    } catch {
      console.info("[Finance OS] Investment holdings are not available for this item.");
      return;
    }

    const accounts = this.db
      .prepare("SELECT id FROM accounts WHERE institution_id = ?")
      .all(institutionId);
    const accountIds = new Set(accounts.map((row) => row.id));
    const securities = new Map(
      (response.securities ?? []).map((security) => [
        security.security_id,
        security,
      ]),
    );
    const now = this.now().toISOString();
    const remove = this.db.prepare("DELETE FROM holdings WHERE account_id = ?");
    const insert = this.db.prepare(`
      INSERT INTO holdings (
        id, account_id, security_id, symbol, name, value, gain, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const totals = new Map();

    this.db.exec("BEGIN");
    try {
      for (const account of accounts) remove.run(account.id);
      for (const holding of response.holdings ?? []) {
        if (!accountIds.has(holding.account_id)) continue;
        const security = securities.get(holding.security_id) ?? {};
        const value = numberFrom(holding.institution_value);
        const costBasis = numberFrom(holding.cost_basis);
        const gain = costBasis > 0 ? ((value - costBasis) / costBasis) * 100 : 0;
        insert.run(
          `${holding.account_id}:${holding.security_id}`,
          holding.account_id,
          holding.security_id,
          security.ticker_symbol || "—",
          security.name || "Investment",
          value,
          gain,
          now,
        );
        totals.set(
          holding.account_id,
          (totals.get(holding.account_id) ?? 0) + value,
        );
      }
      const updateBalance = this.db.prepare(
        "UPDATE accounts SET current_balance = ? WHERE id = ?",
      );
      for (const [accountId, total] of totals) {
        updateBalance.run(total, accountId);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  captureBalanceSnapshots(institutionId = null) {
    const now = this.now();
    const accounts = institutionId
      ? this.db
          .prepare(
            "SELECT id, current_balance, available_balance FROM accounts WHERE institution_id = ?",
          )
          .all(institutionId)
      : this.db
          .prepare("SELECT id, current_balance, available_balance FROM accounts")
          .all();
    const statement = this.db.prepare(`
      INSERT INTO balance_snapshots (
        account_id, snapshot_date, current_balance, available_balance, recorded_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(account_id, snapshot_date) DO UPDATE SET
        current_balance = excluded.current_balance,
        available_balance = excluded.available_balance,
        recorded_at = excluded.recorded_at
    `);
    for (const account of accounts) {
      statement.run(
        account.id,
        isoDate(now),
        numberFrom(account.current_balance),
        account.available_balance == null
          ? null
          : numberFrom(account.available_balance),
        now.toISOString(),
      );
    }
  }

  async syncInstitution(institutionId) {
    const institution = this.db
      .prepare("SELECT * FROM institutions WHERE id = ?")
      .get(institutionId);
    if (!institution) {
      throw new FinanceApiError(404, "The connected institution was not found.");
    }
    if (institution.source === "manual") {
      return {
        institutions: 0,
        added: 0,
        modified: 0,
        removed: 0,
        transactionState: "manual",
      };
    }

    const historyId = randomUUID();
    const startedAt = this.now().toISOString();
    this.db
      .prepare(`
        INSERT INTO sync_history (
          id, institution_id, started_at, status
        ) VALUES (?, ?, ?, 'running')
      `)
      .run(historyId, institution.id, startedAt);

    try {
      const accessToken = this.decryptToken(institution.encrypted_access_token);
      await this.syncAccounts(institution.id, accessToken);
      let itemTransactionStatus = null;
      try {
        const itemResponse = await this.plaidPost("/item/get", {
          access_token: accessToken,
        });
        itemTransactionStatus = itemResponse.item?.status?.transactions ?? null;
      } catch (error) {
        console.warn(
          "[Finance OS] Plaid Item transaction status is unavailable:",
          error?.message || "Unknown error",
        );
      }
      const refreshedInstitution = this.db
        .prepare("SELECT * FROM institutions WHERE id = ?")
        .get(institution.id);
      let transactionError = null;
      let transactionResult = { added: 0, modified: 0, removed: 0 };
      try {
        transactionResult = await this.syncTransactions(
          refreshedInstitution,
          accessToken,
        );
      } catch (error) {
        transactionError = error;
      }
      await this.syncRecurring(institution.id, accessToken);
      await this.syncInvestments(institution.id, accessToken);
      this.captureBalanceSnapshots(institution.id);

      const completedAt = this.now().toISOString();
      const coverage = this.db
        .prepare(`
          SELECT
            COUNT(DISTINCT a.id) AS account_count,
            COUNT(t.id) AS transaction_count,
            SUM(
              CASE
                WHEN lower(a.type) IN ('depository', 'credit', 'loan') THEN 1
                ELSE 0
              END
            ) AS transaction_account_count
          FROM accounts a
          LEFT JOIN transactions t ON t.account_id = a.id
          WHERE a.institution_id = ?
        `)
        .get(institution.id);
      const transactionCount = Number(coverage.transaction_count || 0);
      const transactionAccountCount = Number(coverage.transaction_account_count || 0);
      const lastSuccessfulUpdate =
        itemTransactionStatus?.last_successful_update || null;
      const transactionState =
        Number(coverage.account_count || 0) > 0 && transactionAccountCount === 0
          ? "investment_only"
          : transactionStateFrom(
              transactionError?.plaidErrorCode,
              transactionCount,
              lastSuccessfulUpdate,
            );
      const stateWarning = transactionWarning(
        transactionState,
        institution.name,
        transactionError,
      );
      this.db
        .prepare(`
          UPDATE institutions
          SET last_synced_at = ?,
              transaction_sync_state = ?,
              transaction_last_attempt_at = ?,
              transaction_last_successful_update = COALESCE(?, transaction_last_successful_update),
              transaction_error_code = ?,
              transaction_error = ?
          WHERE id = ?
        `)
        .run(
          completedAt,
          transactionState,
          completedAt,
          lastSuccessfulUpdate,
          transactionError?.plaidErrorCode || null,
          transactionError
            ? String(transactionError.message || "Transaction sync failed").slice(0, 500)
            : null,
          institution.id,
        );
      this.db
        .prepare(`
          UPDATE sync_history
          SET completed_at = ?, status = ?,
              added = ?, modified = ?, removed = ?, error = ?
          WHERE id = ?
        `)
        .run(
          completedAt,
          stateWarning ? "partial" : "succeeded",
          transactionResult.added,
          transactionResult.modified,
          transactionResult.removed,
          transactionError
            ? String(transactionError.message || "Transaction sync failed").slice(0, 500)
            : null,
          historyId,
        );
      return {
        institutions: 1,
        ...transactionResult,
        transactionCount,
        transactionState,
        warning: stateWarning,
      };
    } catch (error) {
      const transactionState = transactionStateFrom(
        error?.plaidErrorCode,
        0,
        null,
      );
      this.db
        .prepare(`
          UPDATE institutions
          SET transaction_sync_state = ?,
              transaction_last_attempt_at = ?,
              transaction_error_code = ?,
              transaction_error = ?
          WHERE id = ?
        `)
        .run(
          transactionState,
          this.now().toISOString(),
          error?.plaidErrorCode || null,
          String(error?.message || "Sync failed").slice(0, 500),
          institution.id,
        );
      this.db
        .prepare(`
          UPDATE sync_history
          SET completed_at = ?, status = 'failed', error = ?
          WHERE id = ?
        `)
        .run(
          this.now().toISOString(),
          String(error?.message || "Sync failed").slice(0, 500),
          historyId,
        );
      throw error;
    }
  }

  async syncAll() {
    const institutions = this.db
      .prepare("SELECT id, name FROM institutions WHERE source = 'plaid' ORDER BY created_at")
      .all();
    const result = {
      institutions: institutions.length,
      succeededInstitutions: 0,
      attentionInstitutions: 0,
      failedInstitutions: 0,
      added: 0,
      modified: 0,
      removed: 0,
      failures: [],
    };
    for (const institution of institutions) {
      try {
        const current = await this.syncInstitution(institution.id);
        result.added += current.added;
        result.modified += current.modified;
        result.removed += current.removed;
        if (current.warning) {
          result.attentionInstitutions += 1;
          result.failures.push(current.warning);
        } else {
          result.succeededInstitutions += 1;
        }
      } catch (error) {
        result.failedInstitutions += 1;
        result.failures.push({
          institution: institution.name,
          code: error?.plaidErrorCode || "SYNC_FAILED",
          message: String(error?.message || "Sync failed").slice(0, 500),
        });
      }
    }
    return result;
  }

  async refreshTransactions() {
    const institutions = this.db
      .prepare(`
        SELECT id, name, encrypted_access_token
        FROM institutions
        WHERE source = 'plaid'
        ORDER BY created_at
      `)
      .all();
    const result = { requested: 0, failed: 0, failures: [] };
    for (const institution of institutions) {
      try {
        const accessToken = this.decryptToken(institution.encrypted_access_token);
        await this.plaidPost("/transactions/refresh", {
          access_token: accessToken,
        });
        const attemptedAt = this.now().toISOString();
        this.db
          .prepare(`
            UPDATE institutions
            SET transaction_sync_state = 'refreshing',
                transaction_last_attempt_at = ?,
                transaction_error_code = NULL,
                transaction_error = NULL
            WHERE id = ?
          `)
          .run(attemptedAt, institution.id);
        this.scheduleTransactionCatchup(institution.id, [5_000, 30_000, 90_000]);
        result.requested += 1;
      } catch (error) {
        result.failed += 1;
        result.failures.push({
          institution: institution.name,
          code: error?.plaidErrorCode || "REFRESH_FAILED",
          message: String(error?.message || "Plaid refresh failed").slice(0, 500),
        });
        this.db
          .prepare(`
            UPDATE institutions
            SET transaction_sync_state = ?,
                transaction_last_attempt_at = ?,
                transaction_error_code = ?,
                transaction_error = ?
            WHERE id = ?
          `)
          .run(
            transactionStateFrom(error?.plaidErrorCode, 0, null),
            this.now().toISOString(),
            error?.plaidErrorCode || null,
            String(error?.message || "Plaid refresh failed").slice(0, 500),
            institution.id,
          );
      }
    }
    return result;
  }

  importManualTransactions(payload = {}) {
    const institutionName = String(payload.institutionName || "").trim().slice(0, 120);
    const accountName = String(payload.accountName || "").trim().slice(0, 120);
    const accountKind = String(payload.accountType || "checking").toLowerCase();
    const accountMask = String(payload.accountMask || "")
      .replace(/\D/g, "")
      .slice(-4) || null;
    const rows = Array.isArray(payload.transactions) ? payload.transactions : [];
    if (!institutionName || !accountName) {
      throw new FinanceApiError(400, "Institution and account names are required.");
    }
    if (!rows.length) {
      throw new FinanceApiError(400, "The CSV did not contain any importable transactions.");
    }
    if (rows.length > 20_000) {
      throw new FinanceApiError(413, "Import one statement with at most 20,000 rows at a time.");
    }

    const accountKinds = {
      checking: ["depository", "checking"],
      savings: ["depository", "savings"],
      credit: ["credit", "credit card"],
      investment: ["investment", "brokerage"],
      loan: ["loan", "other"],
      other: ["other", "other"],
    };
    const [type, subtype] = accountKinds[accountKind] ?? accountKinds.other;
    const now = this.now().toISOString();
    let institution = this.db
      .prepare(`
        SELECT id
        FROM institutions
        WHERE source = 'manual' AND lower(name) = lower(?)
        ORDER BY created_at
        LIMIT 1
      `)
      .get(institutionName);
    if (!institution) {
      const id = randomUUID();
      this.db
        .prepare(`
          INSERT INTO institutions (
            id, plaid_item_id, plaid_institution_id, name,
            encrypted_access_token, source, requested_history_days,
            transaction_sync_state, transaction_last_attempt_at,
            last_synced_at, created_at
          ) VALUES (?, ?, NULL, ?, 'manual', 'manual', NULL, 'manual', ?, ?, ?)
        `)
        .run(id, `manual:${id}`, institutionName, now, now, now);
      institution = { id };
    }

    let account = this.db
      .prepare(`
        SELECT id
        FROM accounts
        WHERE institution_id = ?
          AND lower(name) = lower(?)
          AND COALESCE(mask, '') = COALESCE(?, '')
        LIMIT 1
      `)
      .get(institution.id, accountName, accountMask);
    const hasBalance =
      payload.currentBalance !== null &&
      payload.currentBalance !== undefined &&
      String(payload.currentBalance).trim() !== "";
    if (hasBalance && !Number.isFinite(Number(payload.currentBalance))) {
      throw new FinanceApiError(400, "Current balance must be a number when provided.");
    }
    const balance = hasBalance ? numberFrom(payload.currentBalance, 0) : 0;
    if (!account) {
      const id = randomUUID();
      this.db
        .prepare(`
          INSERT INTO accounts (
            id, institution_id, name, official_name, mask, type, subtype,
            current_balance, available_balance, credit_limit, currency,
            last_synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'USD', ?)
        `)
        .run(
          id,
          institution.id,
          accountName,
          `${institutionName} ${accountName}`,
          accountMask,
          type,
          subtype,
          balance,
          now,
        );
      account = { id };
    } else {
      this.db
        .prepare(`
          UPDATE accounts
          SET type = ?, subtype = ?,
              current_balance = CASE WHEN ? = 1 THEN ? ELSE current_balance END,
              last_synced_at = ?
          WHERE id = ?
        `)
        .run(type, subtype, hasBalance ? 1 : 0, balance, now, account.id);
    }

    const insert = this.db.prepare(`
      INSERT INTO transactions (
        id, account_id, name, merchant_name, amount, category_primary,
        category_detailed, payment_channel, date, pending, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'csv', ?, 0, ?)
      ON CONFLICT(id) DO NOTHING
    `);
    const occurrences = new Map();
    let imported = 0;
    let duplicates = 0;
    this.db.exec("BEGIN");
    try {
      for (const row of rows) {
        const date = String(row?.date || "").trim();
        const description = String(row?.description || "Transaction").trim().slice(0, 300);
        const amount = Number(row?.amount);
        if (
          !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date) ||
          Number.isNaN(parseDate(date).getTime()) ||
          isoDate(parseDate(date)) !== date ||
          !Number.isFinite(amount) ||
          !description
        ) {
          throw new FinanceApiError(
            400,
            "Every imported row needs an ISO date, description, and numeric amount.",
          );
        }
        const normalizedAmount = Math.round(amount * 100) / 100;
        const sourceId = String(row?.sourceId || "").trim();
        const duplicateKey = `${date}|${description.toLowerCase()}|${normalizedAmount.toFixed(2)}`;
        const occurrence = occurrences.get(duplicateKey) ?? 0;
        occurrences.set(duplicateKey, occurrence + 1);
        const fingerprint = sourceId
          ? `${institution.id}|${account.id}|${sourceId}`
          : `${institution.id}|${account.id}|${duplicateKey}|${occurrence}`;
        const id = `manual:${createHash("sha256").update(fingerprint).digest("hex").slice(0, 40)}`;
        const result = insert.run(
          id,
          account.id,
          description,
          description,
          normalizedAmount,
          normalizeCategoryForStorage(row?.category, description),
          date,
          now,
        );
        if (Number(result.changes || 0) > 0) imported += 1;
        else duplicates += 1;
      }
      const importId = randomUUID();
      this.db
        .prepare(`
          INSERT INTO manual_imports (
            id, institution_id, account_id, file_name, row_count,
            imported_count, duplicate_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          importId,
          institution.id,
          account.id,
          String(payload.fileName || "statement.csv").slice(0, 240),
          rows.length,
          imported,
          duplicates,
          now,
        );
      this.db
        .prepare(`
          UPDATE institutions
          SET last_synced_at = ?, transaction_last_attempt_at = ?
          WHERE id = ?
        `)
        .run(now, now, institution.id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.captureBalanceSnapshots(institution.id);
    return {
      institution: institutionName,
      account: accountName,
      rows: rows.length,
      imported,
      duplicates,
      transactionCount: Number(
        this.db
          .prepare("SELECT COUNT(*) AS count FROM transactions WHERE account_id = ?")
          .get(account.id).count || 0,
      ),
    };
  }

  getTransactionDiagnostics() {
    const summary = this.db
      .prepare(`
        SELECT
          COUNT(*) AS transaction_count,
          SUM(CASE WHEN pending = 0 THEN 1 ELSE 0 END) AS posted_count,
          SUM(CASE WHEN pending = 1 THEN 1 ELSE 0 END) AS pending_count,
          MIN(date) AS oldest_date,
          MAX(date) AS newest_date
        FROM transactions
      `)
      .get();
    const institutions = this.db
      .prepare(`
        SELECT
          i.id,
          i.name,
          i.source,
          i.transaction_sync_state,
          i.transaction_last_attempt_at,
          i.transaction_last_successful_update,
          i.transaction_error_code,
          i.transaction_error,
          i.last_synced_at,
          i.transactions_cursor,
          COUNT(DISTINCT a.id) AS account_count,
          COUNT(t.id) AS transaction_count,
          MIN(t.date) AS oldest_date,
          MAX(t.date) AS newest_date,
          (
            SELECT sh.status
            FROM sync_history sh
            WHERE sh.institution_id = i.id
            ORDER BY sh.started_at DESC
            LIMIT 1
          ) AS last_sync_status,
          (
            SELECT sh.error
            FROM sync_history sh
            WHERE sh.institution_id = i.id
            ORDER BY sh.started_at DESC
            LIMIT 1
          ) AS last_sync_error
        FROM institutions i
        LEFT JOIN accounts a ON a.institution_id = i.id
        LEFT JOIN transactions t ON t.account_id = a.id
        GROUP BY i.id
        ORDER BY i.source, i.name
      `)
      .all()
      .map((row) => {
        const state = row.source === "manual"
          ? "manual"
          : row.transaction_sync_state || "not_started";
        const actions = {
          ready: "Transactions are stored locally and available to the table.",
          ready_stale: "Stored transactions remain visible, but the latest Plaid update failed. Review the code below before relying on freshness.",
          ready_empty: "Plaid completed an update but returned no supported transaction rows.",
          waiting: "Plaid is still preparing history. Request a refresh, keep Finance OS open, and sync again.",
          refreshing: "Plaid accepted a refresh request. Finance OS will retry automatically.",
          needs_attention: "This Plaid connection needs to be repaired or reauthenticated.",
          unavailable: "Plaid does not provide Transactions for this connection. Use a CSV import.",
          investment_only: "This institution contains investment accounts. Standard Plaid Transactions does not include investment activity; use a statement CSV for now.",
          error: "Plaid returned an institution-specific error. The code below identifies the next action.",
          not_started: "No transaction synchronization has completed yet.",
          initializing: "The connection was saved and initial history is being prepared.",
          manual: "Transactions came from a local CSV import and do not sync automatically.",
        };
        return {
          id: row.id,
          institution: row.name,
          source: row.source || "plaid",
          state,
          accountCount: Number(row.account_count || 0),
          transactionCount: Number(row.transaction_count || 0),
          oldestDate: row.oldest_date || null,
          newestDate: row.newest_date || null,
          lastAttempt: row.transaction_last_attempt_at || null,
          lastSuccessfulUpdate: row.transaction_last_successful_update || null,
          lastSyncedAt: row.last_synced_at || null,
          lastSyncStatus: row.last_sync_status || null,
          cursorPresent: Boolean(row.transactions_cursor),
          errorCode: row.transaction_error_code || null,
          error: row.transaction_error || row.last_sync_error || null,
          recommendedAction: actions[state] || actions.error,
        };
      });
    return {
      storedTransactions: Number(summary.transaction_count || 0),
      postedTransactions: Number(summary.posted_count || 0),
      pendingTransactions: Number(summary.pending_count || 0),
      oldestDate: summary.oldest_date || null,
      newestDate: summary.newest_date || null,
      institutions,
    };
  }

  getDataCoverage() {
    const transactionSummary = this.db
      .prepare(`
        SELECT
          COUNT(*) AS stored_transactions,
          SUM(CASE WHEN pending = 0 THEN 1 ELSE 0 END) AS posted_transactions,
          SUM(CASE WHEN pending = 1 THEN 1 ELSE 0 END) AS pending_transactions,
          MIN(date) AS oldest_transaction_date,
          MAX(date) AS newest_transaction_date,
          COUNT(DISTINCT substr(date, 1, 7)) AS calendar_months
        FROM transactions
      `)
      .get();
    const snapshotSummary = this.db
      .prepare(`
        SELECT
          COUNT(*) AS snapshot_count,
          MIN(snapshot_date) AS oldest_snapshot_date,
          MAX(snapshot_date) AS newest_snapshot_date,
          COUNT(DISTINCT snapshot_date) AS snapshot_days
        FROM balance_snapshots
      `)
      .get();
    const institutions = this.db
      .prepare(`
        SELECT
          i.id,
          i.name,
          i.source,
          i.transaction_sync_state,
          i.requested_history_days,
          COUNT(DISTINCT a.id) AS account_count,
          COUNT(t.id) AS transaction_count,
          MIN(t.date) AS oldest_transaction_date,
          MAX(t.date) AS newest_transaction_date,
          COUNT(DISTINCT substr(t.date, 1, 7)) AS calendar_months
        FROM institutions i
        LEFT JOIN accounts a ON a.institution_id = i.id
        LEFT JOIN transactions t ON t.account_id = a.id
        GROUP BY i.id, i.name, i.source, i.transaction_sync_state, i.requested_history_days
        ORDER BY i.name
      `)
      .all()
      .map((row) => ({
        id: row.id,
        institution: row.name,
        source: row.source || "plaid",
        transactionState: row.transaction_sync_state || "not_started",
        accountCount: Number(row.account_count || 0),
        transactionCount: Number(row.transaction_count || 0),
        requestedHistoryDays:
          row.requested_history_days == null
            ? null
            : Number(row.requested_history_days),
        oldestTransactionDate: row.oldest_transaction_date || null,
        newestTransactionDate: row.newest_transaction_date || null,
        calendarSpanDays: inclusiveDateSpan(
          row.oldest_transaction_date,
          row.newest_transaction_date,
        ),
        calendarMonths: Number(row.calendar_months || 0),
      }));

    return {
      configuredHistoryDays: this.transactionHistoryDays,
      maximumHistoryDays: MAX_TRANSACTION_HISTORY_DAYS,
      storedTransactions: Number(transactionSummary.stored_transactions || 0),
      postedTransactions: Number(transactionSummary.posted_transactions || 0),
      pendingTransactions: Number(transactionSummary.pending_transactions || 0),
      oldestTransactionDate: transactionSummary.oldest_transaction_date || null,
      newestTransactionDate: transactionSummary.newest_transaction_date || null,
      calendarSpanDays: inclusiveDateSpan(
        transactionSummary.oldest_transaction_date,
        transactionSummary.newest_transaction_date,
      ),
      calendarMonths: Number(transactionSummary.calendar_months || 0),
      balanceSnapshotCount: Number(snapshotSummary.snapshot_count || 0),
      oldestBalanceSnapshotDate: snapshotSummary.oldest_snapshot_date || null,
      newestBalanceSnapshotDate: snapshotSummary.newest_snapshot_date || null,
      balanceSnapshotDays: Number(snapshotSummary.snapshot_days || 0),
      institutions,
    };
  }

  getSetupStatus() {
    const connectedInstitutions = Number(
      this.db.prepare("SELECT COUNT(*) AS count FROM institutions").get().count,
    );
    const connectedAccounts = Number(
      this.db.prepare("SELECT COUNT(*) AS count FROM accounts").get().count,
    );
    const successfulSyncs = Number(
      this.db
        .prepare(
          "SELECT COUNT(*) AS count FROM sync_history WHERE status = 'succeeded'",
        )
        .get().count,
    );
    const failedSyncs = Number(
      this.db
        .prepare("SELECT COUNT(*) AS count FROM sync_history WHERE status = 'failed'")
        .get().count,
    );
    const partialSyncs = Number(
      this.db
        .prepare("SELECT COUNT(*) AS count FROM sync_history WHERE status = 'partial'")
        .get().count,
    );
    const manualInstitutions = Number(
      this.db
        .prepare("SELECT COUNT(*) AS count FROM institutions WHERE source = 'manual'")
        .get().count,
    );
    const last = this.db
      .prepare(`
        SELECT completed_at
        FROM sync_history
        WHERE status = 'succeeded'
        ORDER BY completed_at DESC
        LIMIT 1
      `)
      .get();
    const liveDataReady =
      connectedInstitutions > 0 &&
      connectedAccounts > 0 &&
      (successfulSyncs > 0 || partialSyncs > 0 || manualInstitutions > 0);
    return {
      apiReady: true,
      databaseReady: true,
      plaidConfigured: this.plaidConfigured,
      plaidEnvironment: this.plaidEnvironment,
      connectionMode: this.connectionMode,
      oauthConfigured: Boolean(this.plaidRedirectUri),
      realDataAcknowledged: this.realDataAcknowledged,
      storageProfile:
        this.connectionMode === "real"
          ? "Isolated real-data vault"
          : "Isolated Sandbox vault",
      configuredHistoryDays: this.transactionHistoryDays,
      dataCoverage: this.getDataCoverage(),
      connectedInstitutions,
      connectedAccounts,
      successfulSyncs,
      partialSyncs,
      failedSyncs,
      lastSync: formatTimestamp(last?.completed_at, this.timeZone),
      liveDataReady,
      dataMode: liveDataReady ? "local-live" : "local-empty",
    };
  }

  getAccountRows() {
    return this.db
      .prepare(`
        SELECT
          a.*,
          i.name AS institution_name
        FROM accounts a
        JOIN institutions i ON i.id = a.institution_id
        ORDER BY i.name, a.name
      `)
      .all();
  }

  getTransactionRows() {
    return this.db
      .prepare(`
        SELECT
          t.*,
          a.name AS account_name,
          a.mask AS account_mask,
          i.name AS institution_name,
          i.source AS institution_source
        FROM transactions t
        JOIN accounts a ON a.id = t.account_id
        JOIN institutions i ON i.id = a.institution_id
        ORDER BY t.date DESC, t.updated_at DESC
      `)
      .all();
  }

  reconcileTransfers(transactions) {
    const transferEvidence = (row) =>
      [
        row.category_primary,
        row.category_detailed,
        row.name,
        row.merchant_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toUpperCase()
        .includes("TRANSFER");
    const matched = new Set();

    for (const row of transactions) {
      if (matched.has(row.id) || !transferEvidence(row)) continue;
      const rowDate = parseDate(row.date).getTime();
      const partner = transactions
        .filter(
          (candidate) =>
            candidate.id !== row.id &&
            candidate.account_id !== row.account_id &&
            !matched.has(candidate.id) &&
            Math.abs(numberFrom(row.amount) + numberFrom(candidate.amount)) <
              0.01 &&
            Math.abs(parseDate(candidate.date).getTime() - rowDate) <=
              3 * 24 * 60 * 60 * 1000,
        )
        .sort(
          (a, b) =>
            Math.abs(parseDate(a.date).getTime() - rowDate) -
            Math.abs(parseDate(b.date).getTime() - rowDate),
        )[0];
      matched.add(row.id);
      if (partner) matched.add(partner.id);
    }

    for (const row of transactions) {
      if (matched.has(row.id)) row.reconciled_transfer = 1;
    }
    return transactions;
  }

  buildNetWorthHistory(accounts, today) {
    const snapshots = this.db
      .prepare(`
        SELECT
          s.*,
          a.type,
          a.subtype
        FROM balance_snapshots s
        JOIN accounts a ON a.id = s.account_id
        ORDER BY s.snapshot_date, s.recorded_at
      `)
      .all();
    const grouped = new Map();
    for (const snapshot of snapshots) {
      const key = snapshot.snapshot_date.slice(0, 7);
      if (!grouped.has(key)) grouped.set(key, new Map());
      const byAccount = grouped.get(key);
      const previous = byAccount.get(snapshot.account_id);
      if (
        !previous ||
        `${snapshot.snapshot_date}:${snapshot.recorded_at}` >
          `${previous.snapshot_date}:${previous.recorded_at}`
      ) {
        byAccount.set(snapshot.account_id, snapshot);
      }
    }

    const points = Array.from(grouped.entries()).map(([key, rows]) => {
      let cash = 0;
      let investments = 0;
      let credit = 0;
      let loans = 0;
      let latestDate = `${key}-01`;
      for (const row of rows.values()) {
        latestDate = row.snapshot_date > latestDate ? row.snapshot_date : latestDate;
        if (isCash(row)) cash += numberFrom(row.current_balance);
        if (isInvestment(row)) investments += numberFrom(row.current_balance);
        if (isCredit(row)) credit += numberFrom(row.current_balance);
        if (isLoan(row)) loans += numberFrom(row.current_balance);
      }
      const assets = cash + investments;
      const liabilities = credit + loans;
      return {
        date: latestDate,
        label: formatDate(latestDate, { month: "short" }),
        netWorth: Math.round((assets - liabilities) * 100) / 100,
        assets: Math.round(assets * 100) / 100,
        liabilities: Math.round(liabilities * 100) / 100,
        source: "observed",
        cash,
        investments,
        credit,
      };
    });

    if (points.length === 0) {
      const cash = accounts.filter(isCash).reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
      const investments = accounts.filter(isInvestment).reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
      const liabilities = accounts
        .filter((row) => isCredit(row) || isLoan(row))
        .reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
      points.push({
        date: isoDate(today),
        label: formatDate(today, { month: "short" }),
        netWorth: cash + investments - liabilities,
        assets: cash + investments,
        liabilities,
        source: "observed",
        cash,
        investments,
        credit: accounts.filter(isCredit).reduce((sum, row) => sum + numberFrom(row.current_balance), 0),
      });
    }
    return points.sort((a, b) => a.date.localeCompare(b.date));
  }

  buildCashFlow(transactions, currentMonth) {
    const start = addMonths(currentMonth, -5);
    return Array.from({ length: 6 }, (_, offset) => {
      const month = addMonths(start, offset);
      const key = monthKey(month);
      const rows = transactions.filter(
        (row) => !row.pending && row.date.slice(0, 7) === key,
      );
      return {
        month: formatDate(month, { month: "short" }),
        income: rows.filter(isIncome).reduce((sum, row) => sum + numberFrom(row.amount), 0),
        spending: Math.abs(
          rows.filter(isSpending).reduce((sum, row) => sum + numberFrom(row.amount), 0),
        ),
      };
    });
  }

  buildMoneyFlow(transactions, currentMonth) {
    const periodRows = transactions.filter(
      (row) => !row.pending && row.date.slice(0, 7) === monthKey(currentMonth),
    );
    const transferRows = periodRows.filter(isTransfer);
    const matchedRows = transferRows.filter((row) => row.reconciled_transfer);
    const reviewRows = transferRows.filter((row) => !row.reconciled_transfer);
    const internalTransfers = matchedRows.reduce(
      (sum, row) => sum + Math.abs(numberFrom(row.amount)),
      0,
    ) / 2;
    const classifiedRows = Math.max(periodRows.length - reviewRows.length, 0);
    const classificationCoverage = periodRows.length
      ? (classifiedRows / periodRows.length) * 100
      : 100;

    const income = periodRows
      .filter(isIncome)
      .reduce((sum, row) => sum + numberFrom(row.amount), 0);
    const spending = Math.abs(
      periodRows.filter(isSpending).reduce((sum, row) => sum + numberFrom(row.amount), 0),
    );
    const incomeSourceRows = Array.from(
      periodRows.filter(isIncome).reduce((groups, row) => {
        const name = String(row.merchant_name || row.name || "Detected income").trim();
        const current = groups.get(name) ?? { amount: 0, transactionCount: 0 };
        current.amount += numberFrom(row.amount);
        current.transactionCount += 1;
        groups.set(name, current);
        return groups;
      }, new Map()),
      ([name, value]) => ({ name, ...value }),
    ).sort((a, b) => b.amount - a.amount);
    const primaryIncomeSources = incomeSourceRows.slice(0, 5);
    const otherIncomeSources = incomeSourceRows.slice(5);
    if (otherIncomeSources.length) {
      primaryIncomeSources.push({
        name: "Other income",
        amount: otherIncomeSources.reduce((sum, source) => sum + source.amount, 0),
        transactionCount: otherIncomeSources.reduce(
          (sum, source) => sum + source.transactionCount,
          0,
        ),
      });
    }
    const incomeSources = primaryIncomeSources.map((source, index) => ({
      ...source,
      amount: Math.round(source.amount * 100) / 100,
      color: INCOME_COLORS[index % INCOME_COLORS.length],
    }));
    const categories = Array.from(
      periodRows.filter(isSpending).reduce((groups, row) => {
        const name = humanizeCategory(row.category_primary);
        groups.set(name, (groups.get(name) ?? 0) + Math.abs(numberFrom(row.amount)));
        return groups;
      }, new Map()),
      ([name, amount]) => ({
        name,
        amount: Math.round(amount * 100) / 100,
        color: CATEGORY_COLORS[name] || CATEGORY_COLORS.Other,
      }),
    ).sort((a, b) => b.amount - a.amount);
    const spendingByDate = Array.from(
      periodRows.filter(isSpending).reduce((groups, row) => {
        groups.set(
          row.date,
          (groups.get(row.date) ?? 0) + Math.abs(numberFrom(row.amount)),
        );
        return groups;
      }, new Map()).values(),
    ).filter((amount) => amount > 0);
    const activeSpendDays = spendingByDate.length;
    return {
      month: monthKey(currentMonth),
      periodLabel: formatDate(currentMonth, { month: "long", year: "numeric" }),
      externalIncome: Math.round(income * 100) / 100,
      actualSpending: Math.round(spending * 100) / 100,
      netRetained: Math.round((income - spending) * 100) / 100,
      internalTransfers: Math.round(internalTransfers * 100) / 100,
      matchedTransferCount: Math.floor(matchedRows.length / 2),
      reviewTransferCount: reviewRows.length,
      classificationCoverage: Math.round(classificationCoverage * 10) / 10,
      transactionCount: periodRows.length,
      activeSpendDays,
      averageDailySpend: activeSpendDays
        ? Math.round((spending / activeSpendDays) * 100) / 100
        : 0,
      largestSpendDay: spendingByDate.length
        ? Math.round(Math.max(...spendingByDate) * 100) / 100
        : 0,
      incomeSources,
      categories,
    };
  }

  buildSubscriptions() {
    return this.db
      .prepare(`
        SELECT *
        FROM recurring_transactions
        WHERE active = 1
        ORDER BY amount DESC
      `)
      .all()
      .map((row) => ({
        id: row.id,
        merchant: row.merchant_name,
        category: row.category || "Recurring",
        amount: numberFrom(row.amount),
        cadence: String(row.cadence).toUpperCase().includes("ANNUAL")
          ? "Annual"
          : "Monthly",
        nextCharge: row.next_expected_date
          ? formatDate(row.next_expected_date, { month: "short", day: "numeric" })
          : "Estimating",
        status: "Active",
      }));
  }

  buildHoldings() {
    const rows = this.db
      .prepare(`
        SELECT
          h.*,
          a.name AS account_name,
          i.name AS institution_name
        FROM holdings h
        JOIN accounts a ON a.id = h.account_id
        JOIN institutions i ON i.id = a.institution_id
        ORDER BY h.value DESC
      `)
      .all();
    const total = rows.reduce((sum, row) => sum + numberFrom(row.value), 0);
    return rows.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      account: `${row.institution_name} ${row.account_name}`,
      value: numberFrom(row.value),
      allocation: total > 0 ? (numberFrom(row.value) / total) * 100 : 0,
      gain: numberFrom(row.gain),
    }));
  }

  buildCashForecast(today, cash, cashFlow, subscriptions) {
    const incomeMonths = cashFlow.filter((point) => point.income > 0);
    const spendingMonths = cashFlow.filter((point) => point.spending > 0);
    const averageIncome =
      incomeMonths.length > 0
        ? incomeMonths.reduce((sum, point) => sum + point.income, 0) /
          incomeMonths.length
        : 0;
    const averageSpending =
      spendingMonths.length > 0
        ? spendingMonths.reduce((sum, point) => sum + point.spending, 0) /
          spendingMonths.length
        : subscriptions.reduce(
            (sum, subscription) =>
              sum +
              (subscription.cadence === "Annual"
                ? subscription.amount / 12
                : subscription.amount),
            0,
          );
    const dailySpending = averageSpending / 30;
    const floor = numberFrom(this.env.FINANCE_OS_CHECKING_FLOOR, 2000);

    return Array.from({ length: 7 }, (_, index) => index * 5).map((offset) => {
      const date = addDays(today, offset);
      let payCycles = 0;
      for (let day = 1; day <= offset; day += 1) {
        const projected = addDays(today, day);
        if ([1, 15].includes(projected.getUTCDate())) payCycles += 1;
      }
      const balance =
        cash - dailySpending * offset + payCycles * (averageIncome / 2);
      return {
        date: isoDate(date),
        label:
          offset === 0
            ? "Today"
            : formatDate(date, { month: "short", day: "numeric" }),
        balance: Math.round(balance),
        floor,
        source: offset === 0 ? "observed" : "forecast",
      };
    });
  }

  buildInsights(
    current,
    previous,
    categories,
    subscriptions,
    cashForecast,
    income,
    spending,
    holdings,
  ) {
    if (current.length === 0 && holdings.length === 0) {
      return [
        {
          id: "connect-first-account",
          title: "Connect your first Sandbox account",
          detail:
            "Finance OS will replace this empty state with observations grounded in synchronized accounts and transactions.",
          type: "cash",
          severity: "info",
        },
      ];
    }

    const insights = [];
    const currentDining = Math.abs(
      current
        .filter((row) => humanizeCategory(row.category_primary) === "Dining")
        .reduce((sum, row) => sum + numberFrom(row.amount), 0),
    );
    const previousDining = Math.abs(
      previous
        .filter((row) => humanizeCategory(row.category_primary) === "Dining")
        .reduce((sum, row) => sum + numberFrom(row.amount), 0),
    );
    if (currentDining > 0) {
      const change = percentChange(currentDining, previousDining);
      insights.push({
        id: "dining-change",
        title:
          previousDining > 0
            ? `Dining is ${Math.abs(change).toFixed(0)}% ${change >= 0 ? "above" : "below"} last month`
            : "Dining activity started this month",
        detail: `Posted dining spending is $${currentDining.toFixed(0)} so far this month.`,
        type: "spending",
        severity: change > 20 ? "attention" : "info",
      });
    }
    if (categories[0]) {
      insights.push({
        id: "largest-category",
        title: `${categories[0].name} is your largest spending category`,
        detail: `$${categories[0].amount.toFixed(0)} of posted spending is in this category this month.`,
        type: "spending",
        severity: "info",
      });
    }
    if (subscriptions.length > 0) {
      const monthly = subscriptions.reduce(
        (sum, subscription) =>
          sum +
          (subscription.cadence === "Annual"
            ? subscription.amount / 12
            : subscription.amount),
        0,
      );
      insights.push({
        id: "subscriptions",
        title: `${subscriptions.length} recurring charges detected`,
        detail: `Estimated recurring cost is $${monthly.toFixed(0)} per month.`,
        type: "subscription",
        severity: "info",
      });
    }
    const floor = numberFrom(this.env.FINANCE_OS_CHECKING_FLOOR, 2000);
    const projectedLow = Math.min(
      ...cashForecast.map((point) => point.balance),
    );
    insights.push({
      id: "cash-floor",
      title:
        projectedLow >= floor
          ? `Cash remains above your $${floor.toFixed(0)} floor`
          : `Cash may fall below your $${floor.toFixed(0)} floor`,
      detail: `The lowest baseline projection over 30 days is $${projectedLow.toFixed(0)}.`,
      type: "cash",
      severity: projectedLow >= floor ? "positive" : "attention",
    });
    if (income > spending && income > 0) {
      insights.push({
        id: "savings-rate",
        title: `Posted cash-flow savings rate is ${(((income - spending) / income) * 100).toFixed(0)}%`,
        detail: "Confirmed income is currently ahead of posted spending this month.",
        type: "income",
        severity: "positive",
      });
    }
    return insights.slice(0, 6);
  }

  buildTimeline(transactions) {
    const events = transactions
      .filter((row) => !row.pending)
      .slice(0, 10)
      .map((row) => {
        const transfer = isTransfer(row);
        const income = isIncome(row);
        const merchant = row.merchant_name || row.name;
        return {
          sortDate: `${row.date}T00:00:00.000Z`,
          value: {
            id: `transaction-${row.id}`,
            date: formatDate(row.date, { month: "short", day: "numeric" }),
            title: transfer
              ? "Internal transfer posted"
              : income
                ? `${merchant} deposited`
                : `${merchant} posted`,
            detail: `${humanizeCategory(row.category_primary)} · ${row.institution_name} ${row.account_name}`,
            type: transfer ? "transfer" : income ? "income" : "purchase",
            severity:
              !income && !transfer && Math.abs(numberFrom(row.amount)) >= 500
                ? "attention"
                : income
                  ? "positive"
                  : "info",
            amount: numberFrom(row.amount),
          },
        };
      });
    const lastSync = this.db
      .prepare(`
        SELECT s.*, i.name AS institution_name
        FROM sync_history s
        JOIN institutions i ON i.id = s.institution_id
        WHERE s.status = 'succeeded'
        ORDER BY s.completed_at DESC
        LIMIT 1
      `)
      .get();
    if (lastSync?.completed_at) {
      events.push({
        sortDate: lastSync.completed_at,
        value: {
          id: `sync-${lastSync.id}`,
          date: formatTimestamp(lastSync.completed_at, this.timeZone),
          title: `${lastSync.institution_name} synced`,
          detail: `${lastSync.added} new, ${lastSync.modified} updated, and ${lastSync.removed} removed transactions.`,
          type: "sync",
          severity: "positive",
        },
      });
    }
    return events
      .sort((a, b) => b.sortDate.localeCompare(a.sortDate))
      .slice(0, 10)
      .map((event) => event.value);
  }

  getProfile() {
    return {
      checkingFloor: numberFrom(this.env.FINANCE_OS_CHECKING_FLOOR, 2000),
      emergencyFundTarget: numberFrom(
        this.env.FINANCE_OS_EMERGENCY_FUND_TARGET,
        10000,
      ),
      monthlyInvestmentContribution: numberFrom(
        this.env.FINANCE_OS_MONTHLY_INVESTMENT,
        1750,
      ),
      primaryGoal: this.env.FINANCE_OS_PRIMARY_GOAL || "Property fund",
      primaryGoalTarget: numberFrom(
        this.env.FINANCE_OS_PRIMARY_GOAL_TARGET,
        120000,
      ),
      primaryGoalDate: this.env.FINANCE_OS_PRIMARY_GOAL_DATE || "Jun 2030",
      timeZone: this.timeZone,
    };
  }

  getSnapshot() {
    const today = this.now();
    const currentMonth = startOfMonth(today);
    const previousMonth = addMonths(currentMonth, -1);
    const accounts = this.getAccountRows();
    const transactions = this.reconcileTransfers(this.getTransactionRows());
    const current = transactions.filter(
      (row) => !row.pending && row.date.slice(0, 7) === monthKey(currentMonth),
    );
    const previous = transactions.filter(
      (row) => !row.pending && row.date.slice(0, 7) === monthKey(previousMonth),
    );

    const cash = accounts
      .filter(isCash)
      .reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
    const investments = accounts
      .filter(isInvestment)
      .reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
    const creditCards = accounts
      .filter(isCredit)
      .reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
    const loans = accounts
      .filter(isLoan)
      .reduce((sum, row) => sum + numberFrom(row.current_balance), 0);
    const netWorth = cash + investments - creditCards - loans;
    const income = current
      .filter(isIncome)
      .reduce((sum, row) => sum + numberFrom(row.amount), 0);
    const spending = Math.abs(
      current
        .filter(isSpending)
        .reduce((sum, row) => sum + numberFrom(row.amount), 0),
    );
    const previousIncome = previous
      .filter(isIncome)
      .reduce((sum, row) => sum + numberFrom(row.amount), 0);
    const previousSpending = Math.abs(
      previous
        .filter(isSpending)
        .reduce((sum, row) => sum + numberFrom(row.amount), 0),
    );

    const netWorthInternal = this.buildNetWorthHistory(accounts, today);
    const prior = netWorthInternal.at(-2) ?? netWorthInternal.at(-1);
    const cashFlow = this.buildCashFlow(transactions, currentMonth);
    const earliestMonth = transactions.length
      ? startOfMonth(parseDate(transactions.at(-1).date))
      : addMonths(currentMonth, -5);
    const historyStart = earliestMonth;
    const historyLength = Math.max(
      1,
      (currentMonth.getUTCFullYear() - historyStart.getUTCFullYear()) * 12 +
        currentMonth.getUTCMonth() - historyStart.getUTCMonth() + 1,
    );
    const moneyFlowHistory = Array.from({ length: historyLength }, (_, offset) =>
      this.buildMoneyFlow(transactions, addMonths(historyStart, offset)),
    ).reverse();
    const moneyFlow = moneyFlowHistory[0];
    const categories = Array.from(
      current
        .filter(isSpending)
        .reduce((groups, row) => {
          const name = humanizeCategory(row.category_primary);
          groups.set(
            name,
            (groups.get(name) ?? 0) + Math.abs(numberFrom(row.amount)),
          );
          return groups;
        }, new Map()),
      ([name, amount]) => ({
        name,
        amount: Math.round(amount * 100) / 100,
        color: CATEGORY_COLORS[name] || CATEGORY_COLORS.Other,
      }),
    ).sort((a, b) => b.amount - a.amount);
    const subscriptions = this.buildSubscriptions();
    const holdings = this.buildHoldings();
    const cashForecast = this.buildCashForecast(
      today,
      cash,
      cashFlow,
      subscriptions,
    );
    const profile = this.getProfile();

    return {
      asOf:
        formatTimestamp(
          accounts
            .map((row) => row.last_synced_at)
            .filter(Boolean)
            .sort()
            .at(-1),
          this.timeZone,
        ) || "Waiting for first sync",
      metrics: [
        metric(
          "net-worth",
          "Net Worth",
          netWorth,
          percentChange(netWorth, prior?.netWorth ?? netWorth),
        ),
        metric(
          "cash",
          "Cash",
          cash,
          percentChange(cash, prior?.cash ?? cash),
        ),
        metric(
          "investments",
          "Investments",
          investments,
          percentChange(investments, prior?.investments ?? investments),
        ),
        metric(
          "credit-cards",
          "Credit Card Debt",
          creditCards,
          percentChange(creditCards, prior?.credit ?? creditCards),
          true,
        ),
        metric(
          "income",
          "Monthly Income",
          income,
          percentChange(income, previousIncome),
        ),
        metric(
          "spending",
          "Monthly Spending",
          spending,
          percentChange(spending, previousSpending),
          true,
        ),
      ],
      cashFlow,
      moneyFlow,
      moneyFlowHistory,
      netWorthHistory: netWorthInternal.map((point) => ({
        date: point.date,
        label: point.label,
        netWorth: point.netWorth,
        assets: point.assets,
        liabilities: point.liabilities,
        source: point.source,
      })),
      cashForecast,
      investmentProjection: buildInvestmentProjection(
        investments,
        profile.monthlyInvestmentContribution,
      ),
      categories,
      transactions: this.formatTransactions(transactions.slice(0, 100)),
      accounts: accounts.map((row) => ({
        id: row.id,
        institution: row.institution_name,
        name: row.name,
        mask: row.mask || "—",
        type: accountType(row),
        balance: numberFrom(row.current_balance),
        availableBalance:
          row.available_balance == null
            ? null
            : numberFrom(row.available_balance),
        creditLimit:
          row.credit_limit == null ? null : numberFrom(row.credit_limit),
        lastSync:
          formatTimestamp(row.last_synced_at, this.timeZone) || "Not synced",
      })),
      subscriptions,
      holdings,
      insights: this.buildInsights(
        current,
        previous,
        categories,
        subscriptions,
        cashForecast,
        income,
        spending,
        holdings,
      ),
      timeline: this.buildTimeline(transactions),
      profile,
    };
  }

  formatTransactions(rows) {
    return rows.map((row) => ({
      id: row.id,
      merchant: row.merchant_name || row.name,
      category: humanizeCategory(row.category_primary),
      account: `${row.institution_name} ${row.account_name} •• ${row.account_mask || "—"}`,
      date: formatDate(row.date, {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      isoDate: row.date,
      amount: numberFrom(row.amount),
      pending: Boolean(row.pending),
      paymentChannel: row.payment_channel ?? null,
      source: row.institution_source === "manual" ? "manual" : "plaid",
      flowType: isTransfer(row)
        ? "transfer"
        : isIncome(row)
          ? "income"
          : isSpending(row)
            ? "spending"
            : "other",
    }));
  }

  getCalendarMonth(requestedMonth) {
    const month = String(
      requestedMonth || monthKey(startOfMonth(this.now())),
    );
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new FinanceApiError(400, "Calendar month must use YYYY-MM format.");
    }

    const transactions = this.reconcileTransfers(this.getTransactionRows());
    const periodRows = transactions.filter((row) => row.date.slice(0, 7) === month);
    const flow = this.buildMoneyFlow(transactions, parseDate(`${month}-01`));
    const days = Array.from(
      periodRows.reduce((groups, row) => {
        const current = groups.get(row.date) ?? {
          date: row.date,
          income: 0,
          spending: 0,
          internalTransfers: 0,
          transactionCount: 0,
          pendingCount: 0,
          transferCount: 0,
        };
        current.transactionCount += 1;
        if (row.pending) {
          current.pendingCount += 1;
        } else if (isIncome(row)) {
          current.income += numberFrom(row.amount);
        } else if (isSpending(row)) {
          current.spending += Math.abs(numberFrom(row.amount));
        }
        if (!row.pending && isTransfer(row)) {
          current.transferCount += 1;
          if (row.reconciled_transfer) {
            current.internalTransfers += Math.abs(numberFrom(row.amount)) / 2;
          }
        }
        groups.set(row.date, current);
        return groups;
      }, new Map()).values(),
      (day) => ({
        ...day,
        income: Math.round(day.income * 100) / 100,
        spending: Math.round(day.spending * 100) / 100,
        internalTransfers: Math.round(day.internalTransfers * 100) / 100,
      }),
    ).sort((a, b) => a.date.localeCompare(b.date));

    return {
      ...flow,
      activeTransactionDays: days.length,
      days,
      transactions: this.formatTransactions(periodRows),
    };
  }

  searchTransactions(url) {
    const search = String(url.searchParams.get("search") || "").toLowerCase();
    const category = String(url.searchParams.get("category") || "").toLowerCase();
    const account = String(url.searchParams.get("account") || "").toLowerCase();
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const minimum = numberFrom(url.searchParams.get("minimumAmount"), -1);
    const maximum = numberFrom(url.searchParams.get("maximumAmount"), -1);
    const pending = url.searchParams.has("pending")
      ? booleanFrom(url.searchParams.get("pending"))
      : null;

    const rows = this.reconcileTransfers(this.getTransactionRows()).filter((row) => {
      const merchant = `${row.merchant_name || ""} ${row.name || ""} ${row.category_primary || ""}`.toLowerCase();
      const accountName = `${row.institution_name} ${row.account_name}`.toLowerCase();
      const amount = Math.abs(numberFrom(row.amount));
      return (
        (!search || merchant.includes(search)) &&
        (!category ||
          humanizeCategory(row.category_primary).toLowerCase() === category) &&
        (!account || accountName.includes(account)) &&
        (!from || row.date >= from) &&
        (!to || row.date <= to) &&
        (minimum < 0 || amount >= minimum) &&
        (maximum < 0 || amount <= maximum) &&
        (pending === null || Boolean(row.pending) === pending)
      );
    });
    return this.formatTransactions(rows);
  }

  startAutomaticSync() {
    if (
      this.scheduler ||
      !booleanFrom(this.env.FINANCE_OS_AUTO_SYNC, true)
    ) {
      return;
    }
    const scheduledHours = [
      numberFrom(this.env.FINANCE_OS_MORNING_SYNC_HOUR, 6),
      numberFrom(this.env.FINANCE_OS_EVENING_SYNC_HOUR, 18),
    ].filter((hour, index, all) => hour >= 0 && hour <= 23 && all.indexOf(hour) === index);

    const check = async () => {
      if (!this.plaidConfigured) return;
      const institutions = Number(
        this.db
          .prepare("SELECT COUNT(*) AS count FROM institutions WHERE source = 'plaid'")
          .get().count,
      );
      if (institutions === 0) return;

      const now = this.now();
      let localParts;
      try {
        localParts = new Intl.DateTimeFormat("en-US", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
            hour: "2-digit",
            hourCycle: "h23",
            timeZone: this.timeZone,
        })
          .formatToParts(now)
          .reduce((parts, part) => {
            if (part.type !== "literal") parts[part.type] = part.value;
            return parts;
          }, {});
      } catch {
        localParts = {
          year: String(now.getUTCFullYear()),
          month: String(now.getUTCMonth() + 1).padStart(2, "0"),
          day: String(now.getUTCDate()).padStart(2, "0"),
          hour: String(now.getUTCHours()).padStart(2, "0"),
        };
      }
      const localHour = Number(localParts.hour);
      const dueHour = scheduledHours
        .filter((hour) => hour <= localHour)
        .sort((a, b) => b - a)[0];
      if (dueHour === undefined) return;
      const last = this.db
        .prepare(`
          SELECT completed_at
          FROM sync_history
          WHERE status = 'succeeded'
          ORDER BY completed_at DESC
          LIMIT 1
        `)
        .get();
      if (last?.completed_at) {
        let lastParts;
        try {
          lastParts = new Intl.DateTimeFormat("en-US", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            hourCycle: "h23",
            timeZone: this.timeZone,
          })
            .formatToParts(new Date(last.completed_at))
            .reduce((parts, part) => {
              if (part.type !== "literal") parts[part.type] = part.value;
              return parts;
            }, {});
        } catch {
          const lastDate = new Date(last.completed_at);
          lastParts = {
            year: String(lastDate.getUTCFullYear()),
            month: String(lastDate.getUTCMonth() + 1).padStart(2, "0"),
            day: String(lastDate.getUTCDate()).padStart(2, "0"),
            hour: String(lastDate.getUTCHours()).padStart(2, "0"),
          };
        }
        const todayKey = `${localParts.year}-${localParts.month}-${localParts.day}`;
        const lastKey = `${lastParts.year}-${lastParts.month}-${lastParts.day}`;
        if (lastKey === todayKey && Number(lastParts.hour) >= dueHour) return;
      }
      try {
        await this.syncAll();
        console.info("[Finance OS] Automatic Plaid sync completed.");
      } catch (error) {
        console.error(
          "[Finance OS] Automatic sync failed:",
          error?.message || "Unknown error",
        );
      }
    };

    void check();
    this.scheduler = setInterval(check, 15 * 60 * 1000);
    this.scheduler.unref?.();
  }

  close() {
    if (this.scheduler) clearInterval(this.scheduler);
    this.scheduler = null;
    this.db.close();
  }
}

async function routeRequest(service, request, response) {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  const method = request.method || "GET";
  if (method === "GET" && url.pathname === "/health") {
    return jsonResponse(response, 200, {
      status: "healthy",
      scope: "local",
      timestamp: new Date().toISOString(),
    });
  }
  if (method === "GET" && url.pathname === "/api/setup/status") {
    return jsonResponse(response, 200, service.getSetupStatus());
  }
  if (method === "GET" && url.pathname === "/api/data/coverage") {
    return jsonResponse(response, 200, service.getDataCoverage());
  }
  if (method === "GET" && url.pathname === "/api/dashboard") {
    return jsonResponse(response, 200, service.getSnapshot());
  }
  if (method === "GET" && url.pathname === "/api/accounts") {
    return jsonResponse(response, 200, service.getSnapshot().accounts);
  }
  if (method === "GET" && url.pathname === "/api/transactions") {
    return jsonResponse(response, 200, service.searchTransactions(url));
  }
  if (method === "GET" && url.pathname === "/api/transactions/diagnostics") {
    return jsonResponse(response, 200, service.getTransactionDiagnostics());
  }
  if (method === "GET" && url.pathname === "/api/calendar") {
    return jsonResponse(
      response,
      200,
      service.getCalendarMonth(url.searchParams.get("month")),
    );
  }
  if (method === "GET" && url.pathname === "/api/spending") {
    const snapshot = service.getSnapshot();
    return jsonResponse(response, 200, {
      categories: snapshot.categories,
      cashFlow: snapshot.cashFlow,
    });
  }
  if (method === "GET" && url.pathname === "/api/investments") {
    return jsonResponse(response, 200, service.getSnapshot().holdings);
  }
  if (method === "GET" && url.pathname === "/api/subscriptions") {
    return jsonResponse(response, 200, service.getSnapshot().subscriptions);
  }
  if (method === "GET" && url.pathname === "/api/insights") {
    return jsonResponse(response, 200, service.getSnapshot().insights);
  }
  if (method === "GET" && url.pathname === "/api/timeline") {
    return jsonResponse(response, 200, service.getSnapshot().timeline);
  }
  if (method === "POST" && url.pathname === "/api/plaid/link-token") {
    return jsonResponse(response, 200, await service.createLinkToken());
  }
  if (method === "POST" && url.pathname === "/api/plaid/exchange") {
    const body = await readJsonBody(request);
    return jsonResponse(
      response,
      200,
      await service.exchangePublicToken(body.publicToken),
    );
  }
  if (method === "POST" && url.pathname === "/api/sync/plaid") {
    return jsonResponse(response, 200, await service.syncAll());
  }
  if (method === "POST" && url.pathname === "/api/transactions/refresh") {
    return jsonResponse(response, 200, await service.refreshTransactions());
  }
  if (method === "POST" && url.pathname === "/api/manual/import") {
    const body = await readJsonBody(request);
    return jsonResponse(response, 200, service.importManualTransactions(body));
  }
  return jsonResponse(response, 404, {
    title: "Finance OS endpoint not found.",
    status: 404,
  });
}

export function localFinanceApi(env = process.env) {
  const enabled = booleanFrom(env.NEXT_PUBLIC_FINANCE_API, false);
  return {
    name: "finance-os-local-api",
    apply: "serve",
    configureServer(server) {
      if (!enabled) return;
      const service = new LocalFinanceService({ env });
      service.startAutomaticSync();
      server.httpServer?.once("close", () => service.close());
      server.middlewares.use(async (request, response, next) => {
        const pathname = new URL(
          request.url || "/",
          "http://127.0.0.1",
        ).pathname;
        if (pathname !== "/health" && !pathname.startsWith("/api/")) {
          next();
          return;
        }
        try {
          await routeRequest(service, request, response);
        } catch (error) {
          const status =
            error instanceof FinanceApiError ? error.status : 500;
          if (status >= 500) {
            console.error(
              "[Finance OS] Request failed:",
              error?.message || "Unknown error",
            );
          }
          jsonResponse(response, status, {
            title:
              error instanceof FinanceApiError
                ? error.message
                : "Finance OS could not complete the request.",
            status,
            code:
              error instanceof FinanceApiError
                ? error.plaidErrorCode || null
                : null,
          });
        }
      });
    },
  };
}
