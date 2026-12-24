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
const MAX_INVESTMENT_HISTORY_DAYS = 730;
const PAYROLL_SCHEMA_VERSION = "finance-os-payroll-v1";
const PAYROLL_RECONCILIATION_TOLERANCE = 0.05;
const PAYROLL_NUMERIC_FIELDS = [
  "base_salary",
  "stock_award_income",
  "other_earnings",
  "total_earnings",
  "federal_income_tax",
  "social_security_tax",
  "medicare_tax",
  "wa_cares_tax",
  "total_taxes",
  "hsa_employee_contribution",
  "employee_life_insurance",
  "long_term_disability_imputed_income",
  "espp_contribution",
  "total_benefits",
  "retirement_401k_pretax",
  "retirement_401k_roth",
  "total_retirement",
  "imputed_life_insurance",
  "espp_disqualifying_disposition",
  "employer_401k_match",
  "employer_hsa_contribution",
  "stock_award_taxes_offset",
  "long_term_disability_offset",
  "stock_award_income_offset",
  "total_other_deductions",
  "federal_taxable_wages",
  "net_pay",
  "employee_direct_investments",
  "employer_direct_investments",
  "stock_award_net_value",
  "wealth_received",
  "paystub_reconciliation_difference",
];
const PAYROLL_STORAGE_FIELDS = [
  "schema_version",
  "employer",
  "pay_date",
  "period_start",
  "period_end",
  "pay_frequency",
  ...PAYROLL_NUMERIC_FIELDS,
  "source_file",
  "source_document_sha256",
];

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

function roundMoney(value) {
  return Math.round((numberFrom(value) + Number.EPSILON) * 100) / 100;
}

function validIsoDate(value) {
  const date = String(value || "").trim();
  return (
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date) &&
    !Number.isNaN(parseDate(date).getTime()) &&
    isoDate(parseDate(date)) === date
  );
}

function payrollDifference(left, right) {
  return Math.abs(roundMoney(left) - roundMoney(right));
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
  if (["ITEM_LOGIN_REQUIRED", "ITEM_LOCKED", "USER_SETUP_REQUIRED", "LOCAL_TOKEN_KEY_MISMATCH"].includes(code)) {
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
    // Investment-only Items are legitimate, not failed bank connections.
    return null;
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

function manualInvestmentSubtype(value, accountName = "") {
  const evidence = `${value || ""} ${accountName || ""}`.toUpperCase();
  if (/401\s*\(?K\)?|NETBENEFITS/.test(evidence)) return "401k";
  if (/\bHSA\b|HEALTH SAVINGS/.test(evidence)) return "hsa";
  if (/ROTH/.test(evidence)) return "roth_ira";
  if (/\bIRA\b/.test(evidence)) return "ira";
  return "brokerage";
}

function investmentDestination(row) {
  if (numberFrom(row.amount) >= 0) return null;
  const evidence = [
    row.category_primary,
    row.category_detailed,
    row.name,
    row.merchant_name,
    row.account_name,
    row.institution_name,
  ]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
  if (/\bHSA\b|HEALTH SAVINGS/.test(evidence)) return "HSA";
  if (/401\s*\(?K\)?|NETBENEFITS/.test(evidence)) return "401(k)";
  if (/ROTH/.test(evidence)) return "Roth IRA";
  if (/\bIRA\b/.test(evidence)) return "IRA";
  if (/FIDELITY|FID BKG|SCHWAB|VANGUARD|ROBINHOOD|BROKERAGE|INVESTMENT/.test(evidence)) {
    return evidence.includes("FIDELITY") || evidence.includes("FID BKG")
      ? "Fidelity (unassigned)"
      : "Investment account";
  }
  return null;
}

function isTransfer(row) {
  if (row.reconciled_transfer) return true;
  if (investmentDestination(row)) return true;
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

function normalizePayrollStatement(raw, index) {
  const rowNumber = index + 2;
  if (String(raw?.schema_version || "").trim() !== PAYROLL_SCHEMA_VERSION) {
    throw new FinanceApiError(
      400,
      `Payroll row ${rowNumber} must use schema_version ${PAYROLL_SCHEMA_VERSION}.`,
    );
  }
  const employer = String(raw?.employer || "").trim().slice(0, 160);
  const payDate = String(raw?.pay_date || "").trim();
  const periodStart = String(raw?.period_start || "").trim();
  const periodEnd = String(raw?.period_end || "").trim();
  const payFrequency = String(raw?.pay_frequency || "").trim().toLowerCase().slice(0, 40);
  if (!employer || !validIsoDate(payDate) || !validIsoDate(periodStart) || !validIsoDate(periodEnd)) {
    throw new FinanceApiError(
      400,
      `Payroll row ${rowNumber} needs an employer and valid ISO pay-period dates.`,
    );
  }
  if (periodStart > periodEnd) {
    throw new FinanceApiError(400, `Payroll row ${rowNumber} has an inverted pay period.`);
  }
  if (!payFrequency) {
    throw new FinanceApiError(400, `Payroll row ${rowNumber} needs a pay frequency.`);
  }

  const values = {};
  for (const field of PAYROLL_NUMERIC_FIELDS) {
    const value = Number(raw?.[field]);
    if (!Number.isFinite(value)) {
      throw new FinanceApiError(
        400,
        `Payroll row ${rowNumber} contains an invalid ${field.replaceAll("_", " ")}.`,
      );
    }
    if (field !== "paystub_reconciliation_difference" && value < 0) {
      throw new FinanceApiError(
        400,
        `Payroll row ${rowNumber} contains a negative ${field.replaceAll("_", " ")}.`,
      );
    }
    values[field] = roundMoney(value);
  }

  const checks = [
    [
      "total earnings",
      values.total_earnings,
      values.base_salary + values.stock_award_income + values.other_earnings,
    ],
    [
      "total taxes",
      values.total_taxes,
      values.federal_income_tax + values.social_security_tax +
        values.medicare_tax + values.wa_cares_tax,
    ],
    [
      "total benefits",
      values.total_benefits,
      values.hsa_employee_contribution + values.employee_life_insurance +
        values.espp_contribution - values.long_term_disability_imputed_income,
    ],
    [
      "total retirement",
      values.total_retirement,
      values.retirement_401k_pretax + values.retirement_401k_roth,
    ],
    [
      "total other deductions",
      values.total_other_deductions,
      values.long_term_disability_offset + values.stock_award_income_offset -
        values.stock_award_taxes_offset,
    ],
    [
      "net pay",
      values.net_pay,
      values.total_earnings - values.total_taxes - values.total_benefits -
        values.total_retirement - values.total_other_deductions,
    ],
    [
      "federal taxable wages",
      values.federal_taxable_wages,
      values.total_earnings - values.retirement_401k_pretax -
        values.hsa_employee_contribution + values.imputed_life_insurance +
        values.long_term_disability_imputed_income +
        values.espp_disqualifying_disposition,
    ],
    [
      "employee direct investments",
      values.employee_direct_investments,
      values.hsa_employee_contribution + values.espp_contribution +
        values.retirement_401k_pretax + values.retirement_401k_roth,
    ],
    [
      "employer direct investments",
      values.employer_direct_investments,
      values.employer_401k_match + values.employer_hsa_contribution,
    ],
    [
      "stock award net value",
      values.stock_award_net_value,
      values.stock_award_income - values.stock_award_taxes_offset,
    ],
    [
      "wealth received",
      values.wealth_received,
      values.net_pay + values.employee_direct_investments +
        values.employer_direct_investments + values.stock_award_net_value,
    ],
  ];
  for (const [label, supplied, expected] of checks) {
    if (payrollDifference(supplied, expected) > PAYROLL_RECONCILIATION_TOLERANCE) {
      throw new FinanceApiError(
        400,
        `Payroll row ${rowNumber} does not reconcile: ${label} differs by more than five cents.`,
      );
    }
  }
  const calculatedDifference =
    values.total_earnings - values.total_taxes - values.total_benefits -
    values.total_retirement - values.total_other_deductions - values.net_pay;
  if (
    Math.abs(values.paystub_reconciliation_difference) > PAYROLL_RECONCILIATION_TOLERANCE ||
    Math.abs(calculatedDifference) > PAYROLL_RECONCILIATION_TOLERANCE
  ) {
    throw new FinanceApiError(
      400,
      `Payroll row ${rowNumber} has a paystub reconciliation difference above five cents.`,
    );
  }

  const sourceFile = String(raw?.source_file || "pay statement").trim().slice(0, 240);
  const sourceHash = String(raw?.source_document_sha256 || "")
    .trim()
    .toLowerCase()
    .slice(0, 64);
  if (sourceHash && !/^[a-f0-9]{64}$/.test(sourceHash)) {
    throw new FinanceApiError(400, `Payroll row ${rowNumber} has an invalid source hash.`);
  }
  const suppliedId = String(raw?.statement_id || "").trim().toLowerCase();
  const generatedId = `payroll:${createHash("sha256")
    .update(`${employer}|${payDate}|${periodStart}|${periodEnd}|${sourceHash}`)
    .digest("hex")
    .slice(0, 40)}`;
  const id = /^payroll:[a-f0-9]{32,64}$/.test(suppliedId) ? suppliedId : generatedId;
  return {
    id,
    schema_version: PAYROLL_SCHEMA_VERSION,
    employer,
    pay_date: payDate,
    period_start: periodStart,
    period_end: periodEnd,
    pay_frequency: payFrequency,
    ...values,
    paystub_reconciliation_difference: roundMoney(calculatedDifference),
    source_file: sourceFile || "pay statement",
    source_document_sha256: sourceHash || null,
  };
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
    this.timeZone = this.env.FINANCE_OS_TIME_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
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
    this.activeSyncs = new Map();
    this.catchupTimers = new Set();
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

  get investmentLinkEnabled() {
    return this.connectionMode === "sandbox" || booleanFrom(this.env.FINANCE_OS_PLAID_INVESTMENTS_ENABLED, false);
  }

  get investmentHistoryEnabled() {
    return booleanFrom(this.env.FINANCE_OS_PLAID_INVESTMENT_HISTORY_ENABLED, false);
  }

  loadOrCreateEncryptionKey() {
    mkdirSync(dirname(this.keyPath), { recursive: true });
    if (!existsSync(this.keyPath)) {
      // Never silently replace the key for an existing encrypted vault.
      // This avoids making saved access tokens irrecoverable after a move or restore.
      const hasInstitutionsTable = this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'institutions'").get();
      if (hasInstitutionsTable && this.db.prepare("SELECT 1 FROM institutions WHERE encrypted_access_token LIKE 'v1.%' LIMIT 1").get()) {
        this.db.close();
        throw new Error("The Finance OS token key is missing, but this database contains encrypted connections. Restore the original token.key alongside the database before starting Finance OS. Do not create a replacement key.");
      }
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
        investment_sync_state TEXT NOT NULL DEFAULT 'not_started',
        investment_last_sync_at TEXT,
        investment_error_code TEXT,
        investment_error TEXT,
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

      CREATE TABLE IF NOT EXISTS investment_transactions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        security_id TEXT,
        symbol TEXT,
        name TEXT NOT NULL,
        type TEXT,
        subtype TEXT,
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        quantity REAL,
        price REAL,
        fees REAL,
        currency TEXT,
        cancel_transaction_id TEXT,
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
        quantity REAL,
        price REAL,
        cost_basis REAL,
        total_gain REAL,
        as_of_date TEXT,
        position_type TEXT NOT NULL DEFAULT 'security',
        source TEXT NOT NULL DEFAULT 'plaid',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS holding_snapshots (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        snapshot_date TEXT NOT NULL,
        security_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        name TEXT NOT NULL,
        position_type TEXT NOT NULL DEFAULT 'security',
        quantity REAL,
        price REAL,
        value REAL NOT NULL DEFAULT 0,
        cost_basis REAL,
        total_gain REAL,
        gain_percent REAL NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'manual',
        created_at TEXT NOT NULL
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
        batch_id TEXT,
        import_type TEXT NOT NULL DEFAULT 'transactions',
        snapshot_date TEXT,
        file_name TEXT,
        row_count INTEGER NOT NULL,
        imported_count INTEGER NOT NULL,
        duplicate_count INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payroll_imports (
        id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        imported_count INTEGER NOT NULL,
        duplicate_count INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payroll_statements (
        id TEXT PRIMARY KEY,
        schema_version TEXT NOT NULL,
        employer TEXT NOT NULL,
        pay_date TEXT NOT NULL,
        period_start TEXT NOT NULL,
        period_end TEXT NOT NULL,
        pay_frequency TEXT NOT NULL,
        base_salary REAL NOT NULL,
        stock_award_income REAL NOT NULL,
        other_earnings REAL NOT NULL,
        total_earnings REAL NOT NULL,
        federal_income_tax REAL NOT NULL,
        social_security_tax REAL NOT NULL,
        medicare_tax REAL NOT NULL,
        wa_cares_tax REAL NOT NULL,
        total_taxes REAL NOT NULL,
        hsa_employee_contribution REAL NOT NULL,
        employee_life_insurance REAL NOT NULL,
        long_term_disability_imputed_income REAL NOT NULL,
        espp_contribution REAL NOT NULL,
        total_benefits REAL NOT NULL,
        retirement_401k_pretax REAL NOT NULL,
        retirement_401k_roth REAL NOT NULL,
        total_retirement REAL NOT NULL,
        imputed_life_insurance REAL NOT NULL,
        espp_disqualifying_disposition REAL NOT NULL,
        employer_401k_match REAL NOT NULL,
        employer_hsa_contribution REAL NOT NULL,
        stock_award_taxes_offset REAL NOT NULL,
        long_term_disability_offset REAL NOT NULL,
        stock_award_income_offset REAL NOT NULL,
        total_other_deductions REAL NOT NULL,
        federal_taxable_wages REAL NOT NULL,
        net_pay REAL NOT NULL,
        employee_direct_investments REAL NOT NULL,
        employer_direct_investments REAL NOT NULL,
        stock_award_net_value REAL NOT NULL,
        wealth_received REAL NOT NULL,
        paystub_reconciliation_difference REAL NOT NULL,
        source_file TEXT NOT NULL,
        source_document_sha256 TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payroll_import_rows (
        import_id TEXT NOT NULL REFERENCES payroll_imports(id) ON DELETE CASCADE,
        statement_id TEXT NOT NULL REFERENCES payroll_statements(id) ON DELETE CASCADE,
        PRIMARY KEY (import_id, statement_id)
      );

      CREATE TABLE IF NOT EXISTS local_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS monthly_plans (
        month TEXT PRIMARY KEY,
        items_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS ix_accounts_institution
        ON accounts(institution_id);
      CREATE INDEX IF NOT EXISTS ix_transactions_account_date
        ON transactions(account_id, date DESC);
      CREATE INDEX IF NOT EXISTS ix_transactions_merchant
        ON transactions(merchant_name);
      CREATE INDEX IF NOT EXISTS ix_investment_transactions_account_date
        ON investment_transactions(account_id, date DESC);
      CREATE INDEX IF NOT EXISTS ix_snapshots_date
        ON balance_snapshots(snapshot_date);
      CREATE INDEX IF NOT EXISTS ix_holding_snapshots_account_date
        ON holding_snapshots(account_id, snapshot_date DESC);
      CREATE INDEX IF NOT EXISTS ix_sync_history_completed
        ON sync_history(completed_at DESC);
      CREATE INDEX IF NOT EXISTS ix_manual_imports_created
        ON manual_imports(created_at DESC);
      CREATE INDEX IF NOT EXISTS ix_payroll_statements_pay_date
        ON payroll_statements(pay_date DESC);
      CREATE INDEX IF NOT EXISTS ix_payroll_imports_created
        ON payroll_imports(created_at DESC);
      CREATE INDEX IF NOT EXISTS ix_payroll_import_rows_statement
        ON payroll_import_rows(statement_id);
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
      ["investment_sync_state", "TEXT NOT NULL DEFAULT 'not_started'"],
      ["investment_last_sync_at", "TEXT"],
      ["investment_error_code", "TEXT"],
      ["investment_error", "TEXT"],
    ];
    for (const [column, definition] of institutionMigrations) {
      if (!institutionColumns.has(column)) {
        this.db.exec(`ALTER TABLE institutions ADD COLUMN ${column} ${definition}`);
      }
    }

    const holdingColumns = new Set(
      this.db
        .prepare("PRAGMA table_info(holdings)")
        .all()
        .map((column) => column.name),
    );
    const holdingMigrations = [
      ["quantity", "REAL"],
      ["price", "REAL"],
      ["cost_basis", "REAL"],
      ["total_gain", "REAL"],
      ["as_of_date", "TEXT"],
      ["position_type", "TEXT NOT NULL DEFAULT 'security'"],
      ["source", "TEXT NOT NULL DEFAULT 'plaid'"],
    ];
    for (const [column, definition] of holdingMigrations) {
      if (!holdingColumns.has(column)) {
        this.db.exec(`ALTER TABLE holdings ADD COLUMN ${column} ${definition}`);
      }
    }

    const manualImportColumns = new Set(
      this.db
        .prepare("PRAGMA table_info(manual_imports)")
        .all()
        .map((column) => column.name),
    );
    const manualImportMigrations = [
      ["batch_id", "TEXT"],
      ["import_type", "TEXT NOT NULL DEFAULT 'transactions'"],
      ["snapshot_date", "TEXT"],
    ];
    for (const [column, definition] of manualImportMigrations) {
      if (!manualImportColumns.has(column)) {
        this.db.exec(`ALTER TABLE manual_imports ADD COLUMN ${column} ${definition}`);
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
    try {
      const [version, iv, tag, ciphertext] = String(value).split(".");
      if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error();
      const decipher = createDecipheriv(
        "aes-256-gcm", this.encryptionKey, Buffer.from(iv, "base64url"),
      );
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final(),
      ]).toString("utf8");
    } catch {
      throw new FinanceApiError(409, "The stored Plaid token cannot be decrypted. Restore the original local token.key before reconnecting this institution.", { plaidErrorCode: "LOCAL_TOKEN_KEY_MISMATCH" });
    }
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

  async createLinkToken(options = {}) {
    const mode = options.mode ?? "bank";
    if (!["bank", "investments", "update"].includes(mode)) {
      throw new FinanceApiError(400, "Unknown Plaid connection mode.");
    }
    const payload = {
      user: { client_user_id: "finance-os-local-user" },
      client_name: "Finance OS",
      country_codes: ["US"],
      language: "en",
    };
    if (mode === "update") {
      const institution = this.db.prepare("SELECT * FROM institutions WHERE id = ? AND source = 'plaid'").get(String(options.institutionId || ""));
      if (!institution) throw new FinanceApiError(404, "The Plaid connection was not found.");
      payload.access_token = this.decryptToken(institution.encrypted_access_token);
      // Update mode repairs the existing Item. Sending products or exchanging a
      // second public token would create a different authorization flow.
    } else if (mode === "investments") {
      if (!this.investmentLinkEnabled) {
        throw new FinanceApiError(403, "Investment connections require Plaid Investments Production access and FINANCE_OS_PLAID_INVESTMENTS_ENABLED=true in .env.local. Review Plaid billing before enabling.");
      }
      payload.products = ["investments"];
    } else {
      payload.products = ["transactions"];
      if (this.investmentLinkEnabled) payload.optional_products = ["investments"];
      payload.transactions = { days_requested: this.transactionHistoryDays };
    }
    if (this.plaidRedirectUri) {
      payload.redirect_uri = this.plaidRedirectUri;
    }
    const response = await this.plaidPost("/link/token/create", payload);
    if (!response.link_token) {
      throw new FinanceApiError(502, "Plaid did not return a Link token.");
    }
    return {
      linkToken: response.link_token,
      expiration: response.expiration || null,
      mode,
      connectionMode: this.connectionMode,
      oauthConfigured: Boolean(this.plaidRedirectUri),
      requestedHistoryDays: this.transactionHistoryDays,
    };
  }

  async completeLinkUpdate(institutionId) {
    const institution = this.db.prepare("SELECT id FROM institutions WHERE id = ? AND source = 'plaid'").get(String(institutionId || ""));
    if (!institution) throw new FinanceApiError(404, "The Plaid connection was not found.");
    try {
      return await this.syncInstitution(institution.id);
    } finally {
      this.scheduleTransactionCatchup(institution.id);
    }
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

    const existing = this.db
      .prepare("SELECT id, plaid_institution_id, name FROM institutions WHERE plaid_item_id = ?")
      .get(exchange.item_id);
    const id = existing?.id ?? randomUUID();
    let institutionId = existing?.plaid_institution_id ?? null;
    let institutionName = existing?.name || "Connected institution";
    const createdAt = this.now().toISOString();
    // Persist the encrypted access token immediately after its single-use
    // exchange. Metadata or the first sync can fail independently of Link.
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
      const itemResponse = await this.plaidPost("/item/get", { access_token: exchange.access_token });
      institutionId = itemResponse.item?.institution_id ?? institutionId;
      if (institutionId) {
        const institutionResponse = await this.plaidPost("/institutions/get_by_id", {
          institution_id: institutionId, country_codes: ["US"],
        });
        institutionName = institutionResponse.institution?.name || institutionName;
      }
      this.db.prepare("UPDATE institutions SET plaid_institution_id = ?, name = ? WHERE id = ?").run(institutionId, institutionName, id);
    } catch {
      console.warn("[Finance OS] Connection saved; institution metadata will be retried during sync.");
    }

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
        this.catchupTimers.delete(timer);
        void this.syncInstitution(institutionId).catch((error) =>
          console.error(
            "[Finance OS] Historical transaction catch-up failed:",
            error?.message || error,
          ),
        );
      }, delay);
      timer.unref?.();
      this.catchupTimers.add(timer);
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
        .prepare("SELECT id FROM accounts WHERE institution_id = ? AND lower(type) IN ('depository', 'credit', 'loan')")
        .all(institution.id)
        .map((row) => row.id),
    );
    let cursor;
    let updates;
    // An invalidated page sequence must restart at the original cursor, not
    // apply a partial set of changes or move the cursor ahead of stored data.
    for (let attempt = 0; attempt < 2; attempt++) {
      cursor = institution.transactions_cursor || null;
      updates = [];
      try {
        let hasMore = true;
        let pages = 0;
        while (hasMore) {
          if (++pages > 100) throw new FinanceApiError(502, "Plaid returned too many transaction pages.");
          const payload = { access_token: accessToken, count: 500 };
          if (cursor) payload.cursor = cursor;
          const response = await this.plaidPost("/transactions/sync", payload);
          updates.push(response);
          cursor = response.next_cursor ?? cursor;
          hasMore = Boolean(response.has_more);
        }
        break;
      } catch (error) {
        if (attempt === 0 && error?.plaidErrorCode === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") continue;
        throw error;
      }
    }
    const totals = { added: 0, modified: 0, removed: 0 };
    this.db.exec("BEGIN");
    try {
      for (const response of updates) {
        for (const item of response.added ?? []) {
          if (this.upsertTransaction(item, accountIds)) totals.added += 1;
        }
        for (const item of response.modified ?? []) {
          if (this.upsertTransaction(item, accountIds)) totals.modified += 1;
        }
        const remove = this.db.prepare("DELETE FROM transactions WHERE id = ? AND account_id IN (SELECT id FROM accounts WHERE institution_id = ?)");
        for (const item of response.removed ?? []) {
          const result = remove.run(item.transaction_id, institution.id);
          totals.removed += Number(result.changes ?? 0);
        }
      }
      this.db.prepare("UPDATE institutions SET transactions_cursor = ? WHERE id = ?").run(cursor, institution.id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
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
    } catch (error) {
      console.info("[Finance OS] Investment holdings are not available for this item.");
      return { available: false, error };
    }

    const accounts = this.db
      .prepare("SELECT id FROM accounts WHERE institution_id = ? AND lower(type) = 'investment'")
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
        id, account_id, security_id, symbol, name, value, gain,
        quantity, price, cost_basis, total_gain, as_of_date,
        position_type, source, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'security', 'plaid', ?)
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
        const totalGain = value - costBasis;
        const gain = costBasis > 0 ? ((value - costBasis) / costBasis) * 100 : 0;
        insert.run(
          `${holding.account_id}:${holding.security_id}`,
          holding.account_id,
          holding.security_id,
          security.ticker_symbol || "—",
          security.name || "Investment",
          value,
          gain,
          holding.quantity == null ? null : numberFrom(holding.quantity),
          holding.institution_price == null
            ? null
            : numberFrom(holding.institution_price),
          holding.cost_basis == null ? null : costBasis,
          holding.cost_basis == null ? null : totalGain,
          isoDate(this.now()),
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
      return { available: true };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async syncInvestmentHistory(institutionId, accessToken) {
    if (!this.investmentHistoryEnabled) return { state: "disabled", warning: null };
    const accountIds = new Set(this.db.prepare("SELECT id FROM accounts WHERE institution_id = ? AND lower(type) = 'investment'").all(institutionId).map((row) => row.id));
    if (!accountIds.size) return { state: "not_applicable", warning: null };

    const start = isoDate(addDays(this.now(), -MAX_INVESTMENT_HISTORY_DAYS));
    const end = isoDate(this.now());
    const count = 100;
    let offset = 0;
    const records = new Map();
    const securities = new Map();
    try {
      // Fetch all pages before writing to SQLite. Incomplete asynchronous
      // history or a failed page must not erase previously observed activity.
      for (let page = 0; page < 200; page++) {
        const response = await this.plaidPost("/investments/transactions/get", {
          access_token: accessToken, start_date: start, end_date: end,
          options: { count, offset },
        });
        const rows = response.investment_transactions ?? [];
        for (const security of response.securities ?? []) securities.set(security.security_id, security);
        for (const row of rows) {
          if (row.investment_transaction_id && accountIds.has(row.account_id) && validIsoDate(row.date)) {
            records.set(row.investment_transaction_id, row);
          }
        }
        offset += rows.length;
        if (offset >= numberFrom(response.total_investment_transactions, offset)) break;
        if (!rows.length || page === 199) throw new FinanceApiError(502, "Plaid returned incomplete investment transaction pages.");
      }

      const now = this.now().toISOString();
      const upsert = this.db.prepare(`
        INSERT INTO investment_transactions (id, account_id, security_id, symbol, name, type, subtype, date, amount, quantity, price, fees, currency, cancel_transaction_id, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          account_id = excluded.account_id, security_id = excluded.security_id,
          symbol = excluded.symbol, name = excluded.name, type = excluded.type,
          subtype = excluded.subtype, date = excluded.date, amount = excluded.amount,
          quantity = excluded.quantity, price = excluded.price, fees = excluded.fees,
          currency = excluded.currency, cancel_transaction_id = excluded.cancel_transaction_id,
          updated_at = excluded.updated_at
      `);
      this.db.exec("BEGIN");
      try {
        for (const row of records.values()) {
          const security = securities.get(row.security_id);
          upsert.run(row.investment_transaction_id, row.account_id, row.security_id ?? null, security?.ticker_symbol ?? null,
            String(row.name || security?.name || "Investment activity"), row.type ?? null, row.subtype ?? null, row.date,
            -numberFrom(row.amount), row.quantity == null ? null : numberFrom(row.quantity),
            row.price == null ? null : numberFrom(row.price), row.fees == null ? null : numberFrom(row.fees),
            row.iso_currency_code ?? null, row.cancel_transaction_id ?? null, now);
        }
        this.db.exec("COMMIT");
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
      const state = records.size ? "ready" : "ready_empty";
      this.db.prepare("UPDATE institutions SET investment_sync_state = ?, investment_last_sync_at = ?, investment_error_code = NULL, investment_error = NULL WHERE id = ?").run(state, now, institutionId);
      return { state, warning: null };
    } catch (error) {
      const code = error?.plaidErrorCode || "INVESTMENT_SYNC_FAILED";
      const state = transactionStateFrom(code, 0, null);
      const message = String(error?.message || "Investment transaction history could not be reached.").slice(0, 500);
      this.db.prepare("UPDATE institutions SET investment_sync_state = ?, investment_error_code = ?, investment_error = ? WHERE id = ?").run(state, code, message, institutionId);
      return { state, warning: { code, message } };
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

  syncInstitution(institutionId) {
    // Catch-up timers, automatic sync, and the user's Sync button may overlap.
    // Only one cursor/portfolio synchronization per Item may run at a time.
    if (this.activeSyncs.has(institutionId)) return this.activeSyncs.get(institutionId);
    const promise = this.performInstitutionSync(institutionId).finally(() => this.activeSyncs.delete(institutionId));
    this.activeSyncs.set(institutionId, promise);
    return promise;
  }

  async performInstitutionSync(institutionId) {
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
        if (itemResponse.item?.institution_id && (!institution.plaid_institution_id || institution.name === "Connected institution")) {
          const reference = await this.plaidPost("/institutions/get_by_id", { institution_id: itemResponse.item.institution_id, country_codes: ["US"] });
          this.db.prepare("UPDATE institutions SET plaid_institution_id = ?, name = ? WHERE id = ?").run(itemResponse.item.institution_id, reference.institution?.name || institution.name, institution.id);
        }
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
      const accountTypes = this.db.prepare("SELECT DISTINCT lower(type) AS type FROM accounts WHERE institution_id = ?").all(institution.id).map((row) => row.type);
      const hasBankAccounts = accountTypes.some((type) => ["depository", "credit", "loan"].includes(type));
      if (hasBankAccounts || !accountTypes.length) {
        try {
          transactionResult = await this.syncTransactions(refreshedInstitution, accessToken);
        } catch (error) {
          transactionError = error;
        }
        await this.syncRecurring(institution.id, accessToken);
      }
      let investmentWarning = null;
      if (accountTypes.includes("investment")) {
        const holdings = await this.syncInvestments(institution.id, accessToken);
        if (!holdings.available) investmentWarning = { institution: institution.name, code: holdings.error?.plaidErrorCode || "INVESTMENT_HOLDINGS_UNAVAILABLE", message: "Investment balances may be available, but holdings could not be refreshed." };
        const history = await this.syncInvestmentHistory(institution.id, accessToken);
        if (history.warning) investmentWarning = { institution: institution.name, ...history.warning };
        if (!this.investmentHistoryEnabled) {
          const state = holdings.available ? "disabled" : transactionStateFrom(investmentWarning?.code, 0, null);
          this.db.prepare("UPDATE institutions SET investment_sync_state = ?, investment_error_code = ?, investment_error = ? WHERE id = ?").run(state, investmentWarning?.code ?? null, investmentWarning?.message ?? null, institution.id);
        }
      }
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
      ) || investmentWarning;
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
            : stateWarning?.message || null,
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
          AND (NOT EXISTS (SELECT 1 FROM accounts WHERE institution_id = institutions.id)
            OR EXISTS (SELECT 1 FROM accounts WHERE institution_id = institutions.id AND lower(type) IN ('depository', 'credit', 'loan')))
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
            id, institution_id, account_id, batch_id, import_type,
            snapshot_date, file_name, row_count, imported_count,
            duplicate_count, created_at
          ) VALUES (?, ?, ?, ?, 'transactions', NULL, ?, ?, ?, ?, ?)
        `)
        .run(
          importId,
          institution.id,
          account.id,
          importId,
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

  importManualHoldings(payload = {}) {
    const institutionName = String(payload.institutionName || "")
      .trim()
      .slice(0, 120);
    const snapshotDate = String(payload.snapshotDate || "").trim();
    const rawAccounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    if (!institutionName) {
      throw new FinanceApiError(400, "An institution name is required.");
    }
    if (
      !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(snapshotDate) ||
      Number.isNaN(parseDate(snapshotDate).getTime()) ||
      isoDate(parseDate(snapshotDate)) !== snapshotDate
    ) {
      throw new FinanceApiError(400, "A valid holdings snapshot date is required.");
    }
    if (!rawAccounts.length) {
      throw new FinanceApiError(400, "The CSV did not contain any investment accounts.");
    }
    if (rawAccounts.length > 100) {
      throw new FinanceApiError(413, "Import at most 100 accounts in one snapshot.");
    }

    const accounts = rawAccounts.map((rawAccount, accountIndex) => {
      const name = String(rawAccount?.name || "").trim().slice(0, 120);
      const mask = String(rawAccount?.mask || "")
        .replace(/\D/g, "")
        .slice(-4) || null;
      const subtype = manualInvestmentSubtype(rawAccount?.type, name);
      const rawHoldings = Array.isArray(rawAccount?.holdings)
        ? rawAccount.holdings
        : [];
      if (!name) {
        throw new FinanceApiError(400, `Investment account ${accountIndex + 1} needs a name.`);
      }
      if (!rawHoldings.length) {
        throw new FinanceApiError(400, `${name} did not contain any holdings.`);
      }
      if (rawHoldings.length > 20_000) {
        throw new FinanceApiError(413, `${name} contains too many holdings for one snapshot.`);
      }

      const holdings = rawHoldings.map((rawHolding, holdingIndex) => {
        const symbol = String(rawHolding?.symbol || "—").trim().slice(0, 32) || "—";
        const holdingName = String(rawHolding?.name || symbol)
          .trim()
          .slice(0, 240) || symbol;
        const value = Number(rawHolding?.value);
        const quantity = rawHolding?.quantity == null || rawHolding.quantity === ""
          ? null
          : Number(rawHolding.quantity);
        const price = rawHolding?.price == null || rawHolding.price === ""
          ? null
          : Number(rawHolding.price);
        const costBasis = rawHolding?.costBasis == null || rawHolding.costBasis === ""
          ? null
          : Number(rawHolding.costBasis);
        const suppliedTotalGain =
          rawHolding?.totalGain == null || rawHolding.totalGain === ""
            ? null
            : Number(rawHolding.totalGain);
        const suppliedGainPercent =
          rawHolding?.gainPercent == null || rawHolding.gainPercent === ""
            ? null
            : Number(rawHolding.gainPercent);
        if (
          !Number.isFinite(value) ||
          (quantity != null && !Number.isFinite(quantity)) ||
          (price != null && !Number.isFinite(price)) ||
          (costBasis != null && !Number.isFinite(costBasis)) ||
          (suppliedTotalGain != null && !Number.isFinite(suppliedTotalGain)) ||
          (suppliedGainPercent != null && !Number.isFinite(suppliedGainPercent))
        ) {
          throw new FinanceApiError(
            400,
            `${name} holding ${holdingIndex + 1} contains an invalid number.`,
          );
        }
        const totalGain = suppliedTotalGain ?? (costBasis == null ? null : value - costBasis);
        const gainPercent = suppliedGainPercent ??
          (costBasis != null && costBasis > 0 ? ((value - costBasis) / costBasis) * 100 : 0);
        return {
          symbol,
          name: holdingName,
          positionType: String(rawHolding?.positionType || "security")
            .trim()
            .toLowerCase()
            .slice(0, 40) || "security",
          value: Math.round(value * 100) / 100,
          quantity,
          price,
          costBasis,
          totalGain,
          gainPercent,
        };
      });
      const derivedBalance = holdings.reduce((sum, holding) => sum + holding.value, 0);
      const suppliedBalance =
        rawAccount?.balance == null || rawAccount.balance === ""
          ? derivedBalance
          : Number(rawAccount.balance);
      if (!Number.isFinite(suppliedBalance)) {
        throw new FinanceApiError(400, `${name} contains an invalid account balance.`);
      }
      return {
        name,
        mask,
        subtype,
        balance: Math.round(suppliedBalance * 100) / 100,
        holdings,
      };
    });

    const totalRows = accounts.reduce((sum, account) => sum + account.holdings.length, 0);
    if (totalRows > 50_000) {
      throw new FinanceApiError(413, "Import at most 50,000 holdings in one snapshot.");
    }

    const now = this.now().toISOString();
    const batchId = randomUUID();
    let institution = this.db
      .prepare(`
        SELECT id
        FROM institutions
        WHERE source = 'manual' AND lower(name) = lower(?)
        ORDER BY created_at
        LIMIT 1
      `)
      .get(institutionName);
    const summaries = [];

    this.db.exec("BEGIN");
    try {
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

      const findAccount = this.db.prepare(`
        SELECT id
        FROM accounts
        WHERE institution_id = ?
          AND lower(name) = lower(?)
          AND COALESCE(mask, '') = COALESCE(?, '')
        LIMIT 1
      `);
      const insertAccount = this.db.prepare(`
        INSERT INTO accounts (
          id, institution_id, name, official_name, mask, type, subtype,
          current_balance, available_balance, credit_limit, currency,
          last_synced_at
        ) VALUES (?, ?, ?, ?, ?, 'investment', ?, ?, NULL, NULL, 'USD', ?)
      `);
      const updateAccount = this.db.prepare(`
        UPDATE accounts
        SET type = 'investment', subtype = ?, current_balance = ?, last_synced_at = ?
        WHERE id = ?
      `);
      const latestSnapshot = this.db.prepare(`
        SELECT MAX(snapshot_date) AS snapshot_date
        FROM holding_snapshots
        WHERE account_id = ?
      `);
      const clearSnapshot = this.db.prepare(
        "DELETE FROM holding_snapshots WHERE account_id = ? AND snapshot_date = ?",
      );
      const insertSnapshot = this.db.prepare(`
        INSERT INTO holding_snapshots (
          id, account_id, snapshot_date, security_id, symbol, name,
          position_type, quantity, price, value, cost_basis, total_gain,
          gain_percent, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)
      `);
      const clearCurrent = this.db.prepare("DELETE FROM holdings WHERE account_id = ?");
      const insertCurrent = this.db.prepare(`
        INSERT INTO holdings (
          id, account_id, security_id, symbol, name, value, gain,
          quantity, price, cost_basis, total_gain, as_of_date,
          position_type, source, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)
      `);
      const saveBalanceSnapshot = this.db.prepare(`
        INSERT INTO balance_snapshots (
          account_id, snapshot_date, current_balance, available_balance, recorded_at
        ) VALUES (?, ?, ?, NULL, ?)
        ON CONFLICT(account_id, snapshot_date) DO UPDATE SET
          current_balance = excluded.current_balance,
          available_balance = excluded.available_balance,
          recorded_at = excluded.recorded_at
      `);
      const saveImport = this.db.prepare(`
        INSERT INTO manual_imports (
          id, institution_id, account_id, batch_id, import_type,
          snapshot_date, file_name, row_count, imported_count,
          duplicate_count, created_at
        ) VALUES (?, ?, ?, ?, 'holdings', ?, ?, ?, ?, 0, ?)
      `);

      for (const accountPayload of accounts) {
        let account = findAccount.get(
          institution.id,
          accountPayload.name,
          accountPayload.mask,
        );
        if (!account) {
          const id = randomUUID();
          insertAccount.run(
            id,
            institution.id,
            accountPayload.name,
            `${institutionName} ${accountPayload.name}`,
            accountPayload.mask,
            accountPayload.subtype,
            accountPayload.balance,
            now,
          );
          account = { id };
        }

        const priorDate = latestSnapshot.get(account.id)?.snapshot_date ?? null;
        const becomesCurrent = !priorDate || snapshotDate >= priorDate;
        clearSnapshot.run(account.id, snapshotDate);
        if (becomesCurrent) clearCurrent.run(account.id);

        for (const holding of accountPayload.holdings) {
          const securityHash = createHash("sha256")
            .update(`${holding.symbol}|${holding.name}|${holding.positionType}`)
            .digest("hex")
            .slice(0, 32);
          const securityId = `manual:${securityHash}`;
          insertSnapshot.run(
            `${account.id}:${snapshotDate}:${securityHash}`,
            account.id,
            snapshotDate,
            securityId,
            holding.symbol,
            holding.name,
            holding.positionType,
            holding.quantity,
            holding.price,
            holding.value,
            holding.costBasis,
            holding.totalGain,
            holding.gainPercent,
            now,
          );
          if (becomesCurrent) {
            insertCurrent.run(
              `${account.id}:${securityId}`,
              account.id,
              securityId,
              holding.symbol,
              holding.name,
              holding.value,
              holding.gainPercent,
              holding.quantity,
              holding.price,
              holding.costBasis,
              holding.totalGain,
              snapshotDate,
              holding.positionType,
              now,
            );
          }
        }
        if (becomesCurrent) {
          updateAccount.run(
            accountPayload.subtype,
            accountPayload.balance,
            now,
            account.id,
          );
        }
        saveBalanceSnapshot.run(
          account.id,
          snapshotDate,
          accountPayload.balance,
          now,
        );
        const importId = randomUUID();
        saveImport.run(
          importId,
          institution.id,
          account.id,
          batchId,
          snapshotDate,
          String(payload.fileName || "holdings.csv").slice(0, 240),
          accountPayload.holdings.length,
          accountPayload.holdings.length,
          now,
        );
        summaries.push({
          id: account.id,
          name: accountPayload.name,
          mask: accountPayload.mask,
          type: accountType({ type: "investment", subtype: accountPayload.subtype }),
          balance: accountPayload.balance,
          holdings: accountPayload.holdings.length,
          current: becomesCurrent,
        });
      }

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

    return {
      batchId,
      institution: institutionName,
      snapshotDate,
      accountCount: summaries.length,
      holdingCount: totalRows,
      totalBalance: Math.round(
        summaries.reduce((sum, account) => sum + account.balance, 0) * 100,
      ) / 100,
      accounts: summaries,
    };
  }

  importPayrollStatements(payload = {}) {
    const rawStatements = Array.isArray(payload.statements) ? payload.statements : [];
    if (!rawStatements.length) {
      throw new FinanceApiError(400, "The payroll CSV did not contain any statements.");
    }
    if (rawStatements.length > 5_000) {
      throw new FinanceApiError(413, "Import at most 5,000 payroll statements at a time.");
    }
    const statements = rawStatements.map(normalizePayrollStatement);
    const now = this.now().toISOString();
    const batchId = randomUUID();
    const fileName = String(payload.fileName || "payroll.csv").trim().slice(0, 240) || "payroll.csv";
    const insertStatement = this.db.prepare(`
      INSERT INTO payroll_statements (
        id, ${PAYROLL_STORAGE_FIELDS.join(", ")}, created_at
      ) VALUES (
        ?, ${PAYROLL_STORAGE_FIELDS.map(() => "?").join(", ")}, ?
      )
      ON CONFLICT(id) DO NOTHING
    `);
    const findStatement = this.db.prepare(`
      SELECT id, employer, pay_date, total_earnings, net_pay, source_document_sha256
      FROM payroll_statements
      WHERE id = ?
    `);
    const mapStatement = this.db.prepare(`
      INSERT INTO payroll_import_rows (import_id, statement_id)
      VALUES (?, ?)
      ON CONFLICT(import_id, statement_id) DO NOTHING
    `);
    let imported = 0;
    let duplicates = 0;
    const seen = new Set();

    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(`
          INSERT INTO payroll_imports (
            id, file_name, row_count, imported_count, duplicate_count, created_at
          ) VALUES (?, ?, ?, 0, 0, ?)
        `)
        .run(batchId, fileName, rawStatements.length, now);
      for (const statement of statements) {
        if (seen.has(statement.id)) {
          duplicates += 1;
          continue;
        }
        seen.add(statement.id);
        const existing = findStatement.get(statement.id);
        if (
          existing &&
          (
            existing.employer !== statement.employer ||
            existing.pay_date !== statement.pay_date ||
            payrollDifference(existing.total_earnings, statement.total_earnings) > 0.01 ||
            payrollDifference(existing.net_pay, statement.net_pay) > 0.01 ||
            (
              existing.source_document_sha256 &&
              statement.source_document_sha256 &&
              existing.source_document_sha256 !== statement.source_document_sha256
            )
          )
        ) {
          throw new FinanceApiError(
            409,
            `Payroll statement ${statement.id} conflicts with a different saved statement.`,
          );
        }
        const result = insertStatement.run(
          statement.id,
          ...PAYROLL_STORAGE_FIELDS.map((field) => statement[field]),
          now,
        );
        if (Number(result.changes || 0) > 0) imported += 1;
        else duplicates += 1;
        mapStatement.run(batchId, statement.id);
      }
      this.db
        .prepare(`
          UPDATE payroll_imports
          SET imported_count = ?, duplicate_count = ?
          WHERE id = ?
        `)
        .run(imported, duplicates, batchId);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    const uniqueStatements = Array.from(
      new Map(statements.map((statement) => [statement.id, statement])).values(),
    );
    return {
      batchId,
      fileName,
      rows: rawStatements.length,
      statements: uniqueStatements.length,
      imported,
      duplicates,
      firstPayDate: uniqueStatements.map((row) => row.pay_date).sort()[0] || null,
      lastPayDate: uniqueStatements.map((row) => row.pay_date).sort().at(-1) || null,
      totalEarnings: roundMoney(
        uniqueStatements.reduce((sum, row) => sum + row.total_earnings, 0),
      ),
      netPay: roundMoney(uniqueStatements.reduce((sum, row) => sum + row.net_pay, 0)),
      employeeDirectInvestments: roundMoney(
        uniqueStatements.reduce((sum, row) => sum + row.employee_direct_investments, 0),
      ),
      employerDirectInvestments: roundMoney(
        uniqueStatements.reduce((sum, row) => sum + row.employer_direct_investments, 0),
      ),
      stockAwardNetValue: roundMoney(
        uniqueStatements.reduce((sum, row) => sum + row.stock_award_net_value, 0),
      ),
      wealthReceived: roundMoney(
        uniqueStatements.reduce((sum, row) => sum + row.wealth_received, 0),
      ),
    };
  }

  deletePayrollImport(batchId) {
    const id = String(batchId || "").trim();
    const imported = this.db
      .prepare("SELECT id, file_name, row_count FROM payroll_imports WHERE id = ?")
      .get(id);
    if (!imported) {
      throw new FinanceApiError(404, "The payroll import was not found.");
    }
    const statementIds = this.db
      .prepare("SELECT statement_id FROM payroll_import_rows WHERE import_id = ?")
      .all(id)
      .map((row) => row.statement_id);
    let removedStatements = 0;
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM payroll_imports WHERE id = ?").run(id);
      const hasReferences = this.db.prepare(`
        SELECT COUNT(*) AS count
        FROM payroll_import_rows
        WHERE statement_id = ?
      `);
      const deleteStatement = this.db.prepare("DELETE FROM payroll_statements WHERE id = ?");
      for (const statementId of statementIds) {
        if (Number(hasReferences.get(statementId).count || 0) === 0) {
          removedStatements += Number(deleteStatement.run(statementId).changes || 0);
        }
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return {
      batchId: id,
      fileName: imported.file_name,
      removedImportRows: Number(imported.row_count || 0),
      removedStatements,
    };
  }

  getPayrollRows() {
    return this.db
      .prepare("SELECT * FROM payroll_statements ORDER BY pay_date DESC, id")
      .all();
  }

  getPayrollSummary() {
    const summary = this.db
      .prepare(`
        SELECT
          COUNT(*) AS statement_count,
          MIN(pay_date) AS first_pay_date,
          MAX(pay_date) AS last_pay_date,
          COUNT(DISTINCT substr(pay_date, 1, 7)) AS month_count,
          COALESCE(SUM(total_earnings), 0) AS total_earnings,
          COALESCE(SUM(total_taxes), 0) AS total_taxes,
          COALESCE(SUM(net_pay), 0) AS net_pay,
          COALESCE(SUM(employee_direct_investments), 0) AS employee_direct_investments,
          COALESCE(SUM(employer_direct_investments), 0) AS employer_direct_investments,
          COALESCE(SUM(stock_award_net_value), 0) AS stock_award_net_value,
          COALESCE(SUM(wealth_received), 0) AS wealth_received
        FROM payroll_statements
      `)
      .get();
    const imports = this.db
      .prepare(`
        SELECT
          pi.id,
          pi.file_name,
          pi.row_count,
          pi.imported_count,
          pi.duplicate_count,
          pi.created_at,
          MIN(ps.pay_date) AS first_pay_date,
          MAX(ps.pay_date) AS last_pay_date,
          COUNT(pir.statement_id) AS statement_count
        FROM payroll_imports pi
        LEFT JOIN payroll_import_rows pir ON pir.import_id = pi.id
        LEFT JOIN payroll_statements ps ON ps.id = pir.statement_id
        GROUP BY pi.id
        ORDER BY pi.created_at DESC
      `)
      .all()
      .map((row) => ({
        id: row.id,
        fileName: row.file_name,
        rowCount: Number(row.row_count || 0),
        importedCount: Number(row.imported_count || 0),
        duplicateCount: Number(row.duplicate_count || 0),
        statementCount: Number(row.statement_count || 0),
        firstPayDate: row.first_pay_date || null,
        lastPayDate: row.last_pay_date || null,
        importedAt: row.created_at,
      }));
    return {
      schemaVersion: PAYROLL_SCHEMA_VERSION,
      statementCount: Number(summary.statement_count || 0),
      monthCount: Number(summary.month_count || 0),
      firstPayDate: summary.first_pay_date || null,
      lastPayDate: summary.last_pay_date || null,
      totalEarnings: roundMoney(summary.total_earnings),
      totalTaxes: roundMoney(summary.total_taxes),
      netPay: roundMoney(summary.net_pay),
      employeeDirectInvestments: roundMoney(summary.employee_direct_investments),
      employerDirectInvestments: roundMoney(summary.employer_direct_investments),
      stockAwardNetValue: roundMoney(summary.stock_award_net_value),
      wealthReceived: roundMoney(summary.wealth_received),
      imports,
    };
  }

  deleteManualAccount(accountId) {
    const account = this.db
      .prepare(`
        SELECT
          a.id,
          a.name,
          a.institution_id,
          i.name AS institution_name,
          i.source AS institution_source
        FROM accounts a
        JOIN institutions i ON i.id = a.institution_id
        WHERE a.id = ?
      `)
      .get(String(accountId || ""));
    if (!account) {
      throw new FinanceApiError(404, "The account was not found.");
    }
    if (account.institution_source !== "manual") {
      throw new FinanceApiError(
        403,
        "Plaid accounts must be removed through the connection workflow, not manual deletion.",
      );
    }

    const transactionCount = Number(
      this.db
        .prepare("SELECT COUNT(*) AS count FROM transactions WHERE account_id = ?")
        .get(account.id).count || 0,
    );
    const holdingCount = Number(
      this.db
        .prepare("SELECT COUNT(*) AS count FROM holdings WHERE account_id = ?")
        .get(account.id).count || 0,
    );
    let institutionDeleted = false;
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM accounts WHERE id = ?").run(account.id);
      const remaining = Number(
        this.db
          .prepare("SELECT COUNT(*) AS count FROM accounts WHERE institution_id = ?")
          .get(account.institution_id).count || 0,
      );
      if (remaining === 0) {
        this.db.prepare("DELETE FROM institutions WHERE id = ?").run(account.institution_id);
        institutionDeleted = true;
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return {
      account: account.name,
      institution: account.institution_name,
      deletedTransactions: transactionCount,
      deletedHoldings: holdingCount,
      institutionDeleted,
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
          investment_only: "This institution contains investment accounts. Review holdings and separate investment activity on Investments.",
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
    const payrollSummary = this.db
      .prepare(`
        SELECT
          COUNT(*) AS statement_count,
          MIN(pay_date) AS first_pay_date,
          MAX(pay_date) AS last_pay_date,
          COUNT(DISTINCT substr(pay_date, 1, 7)) AS month_count
        FROM payroll_statements
      `)
      .get();
    const investmentSummary = this.db.prepare("SELECT COUNT(*) AS count, MIN(date) AS oldest, MAX(date) AS newest FROM investment_transactions").get();
    const institutions = this.db
      .prepare(`
        SELECT
          i.id,
          i.name,
          i.source,
          i.transaction_sync_state,
          i.investment_sync_state,
          i.investment_last_sync_at,
          i.investment_error_code,
          i.investment_error,
          i.encrypted_access_token,
          i.transaction_error_code,
          i.requested_history_days,
          (SELECT COUNT(*) FROM investment_transactions it JOIN accounts ia ON ia.id = it.account_id WHERE ia.institution_id = i.id) AS investment_transaction_count,
          (SELECT COUNT(*) FROM accounts ia WHERE ia.institution_id = i.id AND lower(ia.type) = 'investment') AS investment_account_count,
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
      .map((row) => {
        let tokenState = row.source === "manual" ? "manual" : "stored";
        if (row.source !== "manual") {
          try {
            this.decryptToken(row.encrypted_access_token);
            if (row.transaction_sync_state === "needs_attention" || row.investment_sync_state === "needs_attention") tokenState = "reauthorize";
          } catch {
            tokenState = "key_mismatch";
          }
        }
        return {
        id: row.id,
        institution: row.name,
        source: row.source || "plaid",
        tokenState,
        transactionState: row.transaction_sync_state || "not_started",
        investmentAccountCount: Number(row.investment_account_count || 0),
        investmentTransactionCount: Number(row.investment_transaction_count || 0),
        investmentState: row.source === "manual" ? "manual" : !row.investment_account_count ? "not_applicable" : !this.investmentHistoryEnabled ? "disabled" : row.investment_sync_state || "not_started",
        investmentLastSyncAt: row.investment_last_sync_at || null,
        investmentErrorCode: row.investment_error_code || null,
        investmentError: row.investment_error || null,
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
      };
      });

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
      payrollStatementCount: Number(payrollSummary.statement_count || 0),
      oldestPayrollDate: payrollSummary.first_pay_date || null,
      newestPayrollDate: payrollSummary.last_pay_date || null,
      payrollMonths: Number(payrollSummary.month_count || 0),
      investmentTransactionCount: Number(investmentSummary.count || 0),
      oldestInvestmentTransactionDate: investmentSummary.oldest || null,
      newestInvestmentTransactionDate: investmentSummary.newest || null,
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
      investmentLinkEnabled: this.investmentLinkEnabled,
      investmentHistoryEnabled: this.investmentHistoryEnabled,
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
          i.name AS institution_name,
          i.source AS institution_source
        FROM accounts a
        JOIN institutions i ON i.id = a.institution_id
        ORDER BY i.name, a.name
      `)
      .all();
  }

  getInvestmentActivity(offset = 0, limit = 50) {
    offset = Math.max(0, Math.floor(numberFrom(offset)));
    limit = Math.max(1, Math.min(200, Math.floor(numberFrom(limit, 50))));
    const summary = this.db.prepare("SELECT COUNT(*) AS total, MIN(date) AS oldest, MAX(date) AS newest FROM investment_transactions").get();
    const rows = this.db.prepare(`
      SELECT t.*, a.name AS account_name, i.name AS institution_name
      FROM investment_transactions t JOIN accounts a ON a.id = t.account_id
      JOIN institutions i ON i.id = a.institution_id
      ORDER BY t.date DESC, t.id DESC LIMIT ? OFFSET ?
    `).all(limit, offset);
    return {
      enabled: this.investmentHistoryEnabled,
      total: Number(summary.total || 0),
      oldestDate: summary.oldest ?? null,
      newestDate: summary.newest ?? null,
      entries: rows.map((row) => ({
        id: row.id, date: row.date, name: row.name, symbol: row.symbol,
        institution: row.institution_name, account: row.account_name,
        type: row.type, subtype: row.subtype, amount: numberFrom(row.amount),
        quantity: row.quantity, price: row.price, fees: row.fees, currency: row.currency,
        cancelTransactionId: row.cancel_transaction_id,
      })),
    };
  }

  getMonthlyPlan(month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ""))) throw new FinanceApiError(400, "A valid YYYY-MM plan month is required.");
    const row = this.db.prepare("SELECT items_json, updated_at FROM monthly_plans WHERE month = ?").get(month);
    return { month, items: row ? JSON.parse(row.items_json) : null, updatedAt: row?.updated_at ?? null };
  }

  saveMonthlyPlan(month, items) {
    this.getMonthlyPlan(month);
    if (!Array.isArray(items) || items.length < 1 || items.length > 100) throw new FinanceApiError(400, "The plan must contain 1 to 100 items.");
    const first = parseDate(`${month}-01`);
    const days = addDays(addMonths(first, 1), -1).getUTCDate();
    const ids = new Set();
    const normalized = items.map((item) => {
      const id = String(item?.id || "").trim();
      const label = String(item?.label || "").trim();
      const category = String(item?.category || "").trim();
      const kind = item?.kind;
      const amount = Number(item?.amount);
      const dueDay = Number(item?.dueDay);
      if (!id || id.length > 100 || ids.has(id) || !label || label.length > 120 || !category || category.length > 120 || !["fixed", "flexible", "investing"].includes(kind) || !Number.isFinite(amount) || amount < 0 || amount > 100_000_000 || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > days) {
        throw new FinanceApiError(400, "Every plan item must have a unique ID, valid kind, nonnegative amount, and day within the month.");
      }
      ids.add(id);
      return { id, label, category, kind, amount: roundMoney(amount), dueDay };
    });
    const now = this.now().toISOString();
    this.db.prepare("INSERT INTO monthly_plans (month, items_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(month) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at").run(month, JSON.stringify(normalized), now);
    return { month, items: normalized, updatedAt: now };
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

    const latestByAccount = new Map();
    const points = Array.from(grouped.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, rows]) => {
        for (const row of rows.values()) latestByAccount.set(row.account_id, row);
        let cash = 0;
        let investments = 0;
        let credit = 0;
        let loans = 0;
        let latestDate = `${key}-01`;
        for (const row of latestByAccount.values()) {
          if (row.snapshot_date.slice(0, 7) === key) {
            latestDate = row.snapshot_date > latestDate ? row.snapshot_date : latestDate;
          }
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

  buildSnapshotInvestmentFlows() {
    const rows = this.db
      .prepare(`
        SELECT
          hs.account_id,
          hs.snapshot_date,
          a.name AS account_name,
          a.subtype,
          i.name AS institution_name,
          SUM(hs.cost_basis) AS cost_basis,
          COUNT(hs.cost_basis) AS cost_basis_rows
        FROM holding_snapshots hs
        JOIN accounts a ON a.id = hs.account_id
        JOIN institutions i ON i.id = a.institution_id
        WHERE hs.cost_basis IS NOT NULL
          AND lower(hs.position_type) NOT IN ('cash', 'pending')
        GROUP BY
          hs.account_id,
          hs.snapshot_date,
          a.name,
          a.subtype,
          i.name
        ORDER BY hs.account_id, hs.snapshot_date
      `)
      .all();
    const previousByAccount = new Map();
    const flows = {};
    for (const row of rows) {
      const costBasis = numberFrom(row.cost_basis);
      const previous = previousByAccount.get(row.account_id);
      previousByAccount.set(row.account_id, costBasis);
      if (previous == null) continue;
      const increase = Math.round((costBasis - previous) * 100) / 100;
      if (increase <= 0) continue;
      const month = row.snapshot_date.slice(0, 7);
      const type = accountType({ type: "investment", subtype: row.subtype });
      const destination = `${row.institution_name} ${row.account_name}`;
      const current = flows[month] ?? { total: 0, destinations: [] };
      current.total = Math.round((current.total + increase) * 100) / 100;
      current.destinations.push({
        name: destination,
        accountType: type,
        amount: increase,
        source: "snapshot-estimate",
      });
      flows[month] = current;
    }
    return flows;
  }

  buildPayrollContext(transactions) {
    const statements = this.getPayrollRows().slice().sort((a, b) =>
      a.pay_date.localeCompare(b.pay_date),
    );
    const candidates = transactions.filter((row) => !row.pending && isIncome(row));
    const matchedTransactionIds = new Set();
    const matchByStatementId = new Map();
    const cents = (value) => Math.round(numberFrom(value) * 100);

    for (const statement of statements) {
      const payTime = parseDate(statement.pay_date).getTime();
      const nearby = candidates
        .filter((row) => {
          if (matchedTransactionIds.has(row.id)) return false;
          const dayDistance = Math.abs(parseDate(row.date).getTime() - payTime) / 86_400_000;
          return dayDistance <= 5;
        })
        .sort((left, right) => {
          const leftDistance = Math.abs(parseDate(left.date).getTime() - payTime);
          const rightDistance = Math.abs(parseDate(right.date).getTime() - payTime);
          return leftDistance - rightDistance;
        });
      const target = cents(statement.net_pay);
      let selected = [];
      const single = nearby.find((row) => Math.abs(cents(row.amount) - target) <= 2);
      if (single) {
        selected = [single];
      } else {
        outer: for (let left = 0; left < nearby.length; left += 1) {
          for (let right = left + 1; right < nearby.length; right += 1) {
            if (Math.abs(cents(nearby[left].amount) + cents(nearby[right].amount) - target) <= 2) {
              selected = [nearby[left], nearby[right]];
              break outer;
            }
            for (let third = right + 1; third < nearby.length; third += 1) {
              if (
                Math.abs(
                  cents(nearby[left].amount) + cents(nearby[right].amount) +
                    cents(nearby[third].amount) - target,
                ) <= 2
              ) {
                selected = [nearby[left], nearby[right], nearby[third]];
                break outer;
              }
            }
          }
        }
      }
      if (selected.length) {
        matchByStatementId.set(statement.id, selected.map((row) => row.id));
        for (const row of selected) matchedTransactionIds.add(row.id);
      }
    }
    const investmentAccounts = this.getAccountRows().filter(isInvestment);
    const destinationName = (type, fallback) => {
      const account = investmentAccounts.find((row) => accountType(row) === type);
      if (!account) return fallback;
      const institution = String(account.institution_name || "").trim();
      const name = String(account.name || type).trim();
      return institution && !name.toLowerCase().includes(institution.toLowerCase())
        ? `${institution} ${name}`
        : name;
    };
    return {
      statements,
      matchedTransactionIds,
      matchByStatementId,
      destinationNames: {
        retirement401k: destinationName("401(k)", "Payroll 401(k)"),
        hsa: destinationName("HSA", "Payroll HSA"),
      },
    };
  }

  buildMoneyFlow(
    transactions,
    currentMonth,
    snapshotInvestmentFlows = {},
    payrollContext = null,
  ) {
    const payrollData = payrollContext ?? this.buildPayrollContext(transactions);
    const payrollStatements = payrollData.statements.filter(
      (row) => row.pay_date.slice(0, 7) === monthKey(currentMonth),
    );
    const hasPayroll = payrollStatements.length > 0;
    const periodRows = transactions.filter(
      (row) => !row.pending && row.date.slice(0, 7) === monthKey(currentMonth),
    );
    const investmentRows = periodRows
      .map((row) => ({ row, destination: investmentDestination(row) }))
      .filter((item) => item.destination);
    const investmentRowIds = new Set(investmentRows.map((item) => item.row.id));
    const transferRows = periodRows.filter(isTransfer);
    const matchedRows = transferRows.filter((row) => row.reconciled_transfer);
    const reviewRows = transferRows.filter(
      (row) => !row.reconciled_transfer && !investmentRowIds.has(row.id),
    );
    const internalTransfers = matchedRows.reduce(
      (sum, row) => sum + Math.abs(numberFrom(row.amount)),
      0,
    ) / 2;
    const classifiedRows = Math.max(periodRows.length - reviewRows.length, 0);
    const classificationCoverage = periodRows.length
      ? (classifiedRows / periodRows.length) * 100
      : 100;

    const unmatchedIncomeRows = periodRows
      .filter((row) => isIncome(row) && !payrollData.matchedTransactionIds.has(row.id));
    const bankIncome = unmatchedIncomeRows
      .reduce((sum, row) => sum + numberFrom(row.amount), 0);
    const payrollNetPay = payrollStatements.reduce(
      (sum, row) => sum + numberFrom(row.net_pay),
      0,
    );
    const income = bankIncome + payrollNetPay;
    const spending = Math.abs(
      periodRows.filter(isSpending).reduce((sum, row) => sum + numberFrom(row.amount), 0),
    );
    const detectedDestinations = Array.from(
      investmentRows.reduce((groups, item) => {
        groups.set(
          item.destination,
          (groups.get(item.destination) ?? 0) + Math.abs(numberFrom(item.row.amount)),
        );
        return groups;
      }, new Map()),
      ([name, amount]) => ({
        name,
        accountType: name,
        amount: Math.round(amount * 100) / 100,
        source: "transactions",
      }),
    ).sort((a, b) => b.amount - a.amount);
    const detectedInvestments = detectedDestinations.reduce(
      (sum, destination) => sum + destination.amount,
      0,
    );
    const snapshotEstimate = snapshotInvestmentFlows[monthKey(currentMonth)] ?? {
      total: 0,
      destinations: [],
    };
    const payrollEmployeeInvestments = payrollStatements.reduce(
      (sum, row) => sum + numberFrom(row.employee_direct_investments),
      0,
    );
    const payrollEmployerInvestments = payrollStatements.reduce(
      (sum, row) => sum + numberFrom(row.employer_direct_investments),
      0,
    );
    const payrollStockAwards = payrollStatements.reduce(
      (sum, row) => sum + numberFrom(row.stock_award_net_value),
      0,
    );
    const exactPayrollInvestments =
      payrollEmployeeInvestments + payrollEmployerInvestments + payrollStockAwards;
    const fallbackInvestments =
      detectedInvestments > 0 ? 0 : numberFrom(snapshotEstimate.total);
    const directPayrollInvestments = hasPayroll
      ? exactPayrollInvestments
      : fallbackInvestments;
    const investmentContributions = hasPayroll
      ? exactPayrollInvestments + detectedInvestments
      : detectedInvestments + fallbackInvestments;
    const payrollDestinations = [
      {
        name: payrollData.destinationNames.retirement401k,
        accountType: "401(k)",
        amount: payrollStatements.reduce(
          (sum, row) =>
            sum + numberFrom(row.retirement_401k_pretax) +
              numberFrom(row.retirement_401k_roth) + numberFrom(row.employer_401k_match),
          0,
        ),
        source: "payroll",
      },
      {
        name: payrollData.destinationNames.hsa,
        accountType: "HSA",
        amount: payrollStatements.reduce(
          (sum, row) =>
            sum + numberFrom(row.hsa_employee_contribution) +
              numberFrom(row.employer_hsa_contribution),
          0,
        ),
        source: "payroll",
      },
      {
        name: `${payrollStatements[0]?.employer || "Employer"} ESPP`,
        accountType: "ESPP",
        amount: payrollStatements.reduce(
          (sum, row) => sum + numberFrom(row.espp_contribution),
          0,
        ),
        source: "payroll",
      },
      {
        name: `${payrollStatements[0]?.employer || "Employer"} stock award`,
        accountType: "Stock award",
        amount: payrollStockAwards,
        source: "payroll",
      },
    ]
      .filter((destination) => destination.amount > 0)
      .map((destination) => ({
        ...destination,
        amount: roundMoney(destination.amount),
      }));
    const investmentDestinations = hasPayroll
      ? [...payrollDestinations, ...detectedDestinations]
      : detectedInvestments > 0
        ? detectedDestinations
        : snapshotEstimate.destinations;
    const incomeSourceRows = Array.from(
      unmatchedIncomeRows.reduce((groups, row) => {
        const name = String(row.merchant_name || row.name || "Detected income").trim();
        const current = groups.get(name) ?? { amount: 0, transactionCount: 0 };
        current.amount += numberFrom(row.amount);
        current.transactionCount += 1;
        groups.set(name, current);
        return groups;
      }, new Map()),
      ([name, value]) => ({ name, ...value }),
    ).sort((a, b) => b.amount - a.amount);
    for (const statement of payrollStatements) {
      const existing = incomeSourceRows.find(
        (source) => source.name === `${statement.employer} net pay`,
      );
      if (existing) {
        existing.amount += numberFrom(statement.net_pay);
        existing.transactionCount += 1;
      } else {
        incomeSourceRows.push({
          name: `${statement.employer} net pay`,
          amount: numberFrom(statement.net_pay),
          transactionCount: 1,
        });
      }
    }
    incomeSourceRows.sort((a, b) => b.amount - a.amount);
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
    const payrollFlow = hasPayroll
      ? {
          source: "payroll-import",
          statementCount: payrollStatements.length,
          employers: Array.from(new Set(payrollStatements.map((row) => row.employer))),
          grossPay: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.total_earnings), 0),
          ),
          basePay: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.base_salary), 0),
          ),
          stockAwardIncome: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.stock_award_income), 0),
          ),
          otherEarnings: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.other_earnings), 0),
          ),
          federalTaxableWages: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.federal_taxable_wages), 0),
          ),
          taxes: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.total_taxes), 0),
          ),
          federalIncomeTax: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.federal_income_tax), 0),
          ),
          socialSecurityTax: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.social_security_tax), 0),
          ),
          medicareTax: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.medicare_tax), 0),
          ),
          stateAndLocalTax: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.wa_cares_tax), 0),
          ),
          employeeBenefits: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.employee_life_insurance), 0),
          ),
          employeeDirectInvestments: roundMoney(payrollEmployeeInvestments),
          retirementPretax: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.retirement_401k_pretax), 0),
          ),
          retirementRoth: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.retirement_401k_roth), 0),
          ),
          hsaEmployee: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.hsa_employee_contribution), 0),
          ),
          espp: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.espp_contribution), 0),
          ),
          employerDirectInvestments: roundMoney(payrollEmployerInvestments),
          employer401kMatch: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.employer_401k_match), 0),
          ),
          employerHsa: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.employer_hsa_contribution), 0),
          ),
          stockAwardNetValue: roundMoney(payrollStockAwards),
          netPay: roundMoney(payrollNetPay),
          matchedNetPayCount: payrollStatements.filter((row) =>
            payrollData.matchByStatementId.has(row.id),
          ).length,
          unmatchedNetPayCount: payrollStatements.filter((row) =>
            !payrollData.matchByStatementId.has(row.id),
          ).length,
          matchedDepositCount: payrollStatements.reduce(
            (sum, row) => sum + (payrollData.matchByStatementId.get(row.id)?.length || 0),
            0,
          ),
          wealthReceived: roundMoney(
            payrollStatements.reduce((sum, row) => sum + numberFrom(row.wealth_received), 0),
          ),
          reconciliationDifference: roundMoney(
            payrollStatements.reduce(
              (sum, row) => sum + numberFrom(row.paystub_reconciliation_difference),
              0,
            ),
          ),
        }
      : null;
    return {
      month: monthKey(currentMonth),
      periodLabel: formatDate(currentMonth, { month: "long", year: "numeric" }),
      externalIncome: Math.round(income * 100) / 100,
      actualSpending: Math.round(spending * 100) / 100,
      netRetained: Math.round((income - spending) * 100) / 100,
      cashRetained: Math.round((income - spending - detectedInvestments) * 100) / 100,
      wealthAdded:
        Math.round((income - spending + directPayrollInvestments) * 100) / 100,
      investmentContributions: Math.round(investmentContributions * 100) / 100,
      directPayrollInvestments: Math.round(directPayrollInvestments * 100) / 100,
      cashFundedInvestments: Math.round(detectedInvestments * 100) / 100,
      detectedInvestmentContributions: Math.round(detectedInvestments * 100) / 100,
      estimatedInvestmentContributions: Math.round(numberFrom(snapshotEstimate.total) * 100) / 100,
      investmentContributionSource:
        hasPayroll && detectedInvestments > 0
          ? "mixed"
          : hasPayroll
            ? "payroll"
            : detectedInvestments > 0
              ? "transactions"
              : numberFrom(snapshotEstimate.total) > 0
                ? "snapshot-estimate"
                : "none",
      investmentDestinations,
      payroll: payrollFlow,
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
    const total = rows.reduce(
      (sum, row) => sum + Math.max(numberFrom(row.value), 0),
      0,
    );
    return rows.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      name: row.name,
      account: `${row.institution_name} ${row.account_name}`,
      value: numberFrom(row.value),
      allocation:
        total > 0 ? (Math.max(numberFrom(row.value), 0) / total) * 100 : 0,
      gain: numberFrom(row.gain),
      totalGain:
        row.total_gain == null
          ? row.cost_basis == null
            ? null
            : numberFrom(row.value) - numberFrom(row.cost_basis)
          : numberFrom(row.total_gain),
      quantity: row.quantity == null ? null : numberFrom(row.quantity),
      price: row.price == null ? null : numberFrom(row.price),
      costBasis: row.cost_basis == null ? null : numberFrom(row.cost_basis),
      asOfDate: row.as_of_date ?? null,
      positionType: row.position_type || "security",
      source: row.source || "plaid",
    }));
  }

  buildPortfolioSnapshot() {
    const accountRows = this.db
      .prepare(`
        SELECT
          a.id,
          a.name,
          a.mask,
          a.subtype,
          a.current_balance,
          i.name AS institution_name,
          COUNT(h.id) AS holding_count,
          COALESCE(SUM(h.value), 0) AS holdings_value,
          SUM(h.cost_basis) AS cost_basis,
          SUM(h.total_gain) AS total_gain,
          MAX(h.as_of_date) AS as_of_date
        FROM accounts a
        JOIN institutions i ON i.id = a.institution_id
        LEFT JOIN holdings h ON h.account_id = a.id
        WHERE lower(a.type) = 'investment'
        GROUP BY a.id, a.name, a.mask, a.subtype, a.current_balance, i.name
        ORDER BY a.current_balance DESC
      `)
      .all();
    const totalValue = accountRows.reduce(
      (sum, row) => sum + numberFrom(row.current_balance),
      0,
    );
    const holdingsValue = accountRows.reduce(
      (sum, row) => sum + numberFrom(row.holdings_value),
      0,
    );
    const costBasis = accountRows.reduce(
      (sum, row) => sum + numberFrom(row.cost_basis),
      0,
    );
    const totalGain = accountRows.reduce(
      (sum, row) => sum + numberFrom(row.total_gain),
      0,
    );

    const snapshotRows = this.db
      .prepare(`
        SELECT
          s.account_id,
          s.snapshot_date,
          s.current_balance
        FROM balance_snapshots s
        JOIN accounts a ON a.id = s.account_id
        WHERE lower(a.type) = 'investment'
        ORDER BY s.snapshot_date, s.recorded_at
      `)
      .all();
    const rowsByDate = new Map();
    for (const row of snapshotRows) {
      if (!rowsByDate.has(row.snapshot_date)) rowsByDate.set(row.snapshot_date, []);
      rowsByDate.get(row.snapshot_date).push(row);
    }
    const latestBalances = new Map();
    const history = Array.from(rowsByDate.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, rows]) => {
        for (const row of rows) {
          latestBalances.set(row.account_id, numberFrom(row.current_balance));
        }
        return {
          date,
          label: formatDate(date, { month: "short", year: "numeric" }),
          value:
            Math.round(
              Array.from(latestBalances.values()).reduce((sum, value) => sum + value, 0) *
                100,
            ) / 100,
        };
      });
    const previousValue = history.length > 1 ? history.at(-2).value : null;
    const asOfDate = accountRows
      .map((row) => row.as_of_date)
      .filter(Boolean)
      .sort()
      .at(-1) ?? history.at(-1)?.date ?? null;

    return {
      asOfDate,
      totalValue: Math.round(totalValue * 100) / 100,
      holdingsValue: Math.round(holdingsValue * 100) / 100,
      reconciliation: Math.round((totalValue - holdingsValue) * 100) / 100,
      costBasis: Math.round(costBasis * 100) / 100,
      totalGain: Math.round(totalGain * 100) / 100,
      gainPercent: costBasis > 0 ? (totalGain / costBasis) * 100 : 0,
      accountCount: accountRows.length,
      holdingCount: accountRows.reduce(
        (sum, row) => sum + Number(row.holding_count || 0),
        0,
      ),
      changeSincePriorSnapshot:
        previousValue == null
          ? null
          : Math.round((totalValue - previousValue) * 100) / 100,
      accounts: accountRows.map((row) => ({
        id: row.id,
        institution: row.institution_name,
        name: row.name,
        mask: row.mask || "—",
        type: accountType({ type: "investment", subtype: row.subtype }),
        balance: numberFrom(row.current_balance),
        holdingsValue: numberFrom(row.holdings_value),
        holdingCount: Number(row.holding_count || 0),
        costBasis: row.cost_basis == null ? null : numberFrom(row.cost_basis),
        totalGain: row.total_gain == null ? null : numberFrom(row.total_gain),
        asOfDate: row.as_of_date ?? null,
        allocation: totalValue > 0
          ? (numberFrom(row.current_balance) / totalValue) * 100
          : 0,
      })),
      history,
    };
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
    const floor = numberFrom(this.env.FINANCE_OS_CHECKING_FLOOR, 0);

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
    const floor = numberFrom(this.env.FINANCE_OS_CHECKING_FLOOR, 0);
    const projectedLow = Math.min(
      ...cashForecast.map((point) => point.balance),
    );
    if (floor > 0 && Number.isFinite(projectedLow)) insights.push({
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

  buildTimeline(transactions, offset = 0, limit = 10) {
    const events = transactions
      .filter((row) => !row.pending)
      .map((row) => {
        const transfer = isTransfer(row);
        const income = isIncome(row);
        const merchant = row.merchant_name || row.name;
        return {
          sortDate: `${row.date}T00:00:00.000Z`,
          value: {
            id: `transaction-${row.id}`,
            date: formatDate(row.date, { month: "short", day: "numeric", year: "numeric" }),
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
    const syncs = this.db
      .prepare(`
        SELECT s.*, i.name AS institution_name
        FROM sync_history s
        JOIN institutions i ON i.id = s.institution_id
        WHERE s.completed_at IS NOT NULL
        ORDER BY s.completed_at DESC
      `)
      .all();
    for (const sync of syncs) {
      events.push({
        sortDate: sync.completed_at,
        value: {
          id: `sync-${sync.id}`,
          date: formatTimestamp(sync.completed_at, this.timeZone),
          title: `${sync.institution_name}: ${sync.status === "succeeded" ? "synced" : sync.status === "partial" ? "partial sync" : "sync failed"}`,
          detail: `${sync.added} new, ${sync.modified} updated, and ${sync.removed} removed bank transactions.${sync.error ? " Review Local setup for details." : ""}`,
          type: "sync",
          severity: sync.status === "succeeded" ? "positive" : "attention",
        },
      });
    }
    for (const row of this.getPayrollRows()) {
      events.push({ sortDate: `${row.pay_date}T00:00:00Z`, value: {
        id: `payroll-${row.id}`, date: formatDate(row.pay_date, { month: "short", day: "numeric", year: "numeric" }),
        title: `${row.employer} payroll statement`,
        detail: `Gross ${roundMoney(row.total_earnings).toFixed(2)} · Taxes ${roundMoney(row.total_taxes).toFixed(2)} · Payroll-direct investments ${roundMoney(row.employee_direct_investments + row.employer_direct_investments).toFixed(2)}. Net pay may match a separate bank deposit.`,
        type: "payroll", severity: "positive", amount: numberFrom(row.net_pay),
      } });
    }
    for (const row of this.db.prepare(`SELECT t.*, a.name AS account_name, i.name AS institution_name FROM investment_transactions t JOIN accounts a ON a.id = t.account_id JOIN institutions i ON i.id = a.institution_id`).all()) {
      events.push({ sortDate: `${row.date}T00:00:00Z`, value: {
        id: `investment-${row.id}`, date: formatDate(row.date, { month: "short", day: "numeric", year: "numeric" }),
        title: row.name, detail: `${row.institution_name} ${row.account_name}${row.symbol ? ` · ${row.symbol}` : ""} · Investment activity (not bank income or spending)`,
        type: "investment", severity: "info", amount: numberFrom(row.amount),
      } });
    }
    for (const row of this.db.prepare(`SELECT m.id, m.snapshot_date, m.row_count, i.name AS institution_name, a.name AS account_name FROM manual_imports m JOIN accounts a ON a.id = m.account_id JOIN institutions i ON i.id = m.institution_id WHERE m.import_type = 'holdings' AND m.snapshot_date IS NOT NULL`).all()) {
      events.push({ sortDate: `${row.snapshot_date}T00:00:00Z`, value: {
        id: `snapshot-${row.id}`, date: formatDate(row.snapshot_date, { month: "short", day: "numeric", year: "numeric" }),
        title: `${row.institution_name} holdings snapshot`, detail: `${row.account_name} · ${row.row_count} positions observed`, type: "balance", severity: "info",
      } });
    }
    const sorted = events.sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.value.id.localeCompare(a.value.id));
    return { total: sorted.length, events: sorted.slice(offset, offset + limit).map((event) => event.value) };
  }

  getProfile() {
    return {
      checkingFloor: numberFrom(this.env.FINANCE_OS_CHECKING_FLOOR, 0),
      emergencyFundTarget: numberFrom(
        this.env.FINANCE_OS_EMERGENCY_FUND_TARGET,
        0,
      ),
      monthlyInvestmentContribution: numberFrom(
        this.env.FINANCE_OS_MONTHLY_INVESTMENT,
        0,
      ),
      primaryGoal: this.env.FINANCE_OS_PRIMARY_GOAL || "Not configured",
      primaryGoalTarget: numberFrom(
        this.env.FINANCE_OS_PRIMARY_GOAL_TARGET,
        0,
      ),
      primaryGoalDate: this.env.FINANCE_OS_PRIMARY_GOAL_DATE || "Not configured",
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

    const netWorthInternal = this.buildNetWorthHistory(accounts, today);
    const prior = netWorthInternal.at(-2) ?? netWorthInternal.at(-1);
    const snapshotInvestmentFlows = this.buildSnapshotInvestmentFlows();
    const payrollContext = this.buildPayrollContext(transactions);
    const earliestTransactionMonth = transactions.length
      ? startOfMonth(parseDate(transactions.at(-1).date))
      : addMonths(currentMonth, -5);
    const earliestSnapshotFlowMonth = Object.keys(snapshotInvestmentFlows).sort()[0];
    const earliestSnapshotMonth = earliestSnapshotFlowMonth
      ? parseDate(`${earliestSnapshotFlowMonth}-01`)
      : earliestTransactionMonth;
    const earliestPayrollMonth = payrollContext.statements.length
      ? parseDate(`${payrollContext.statements[0].pay_date.slice(0, 7)}-01`)
      : earliestTransactionMonth;
    const historyStart = [earliestTransactionMonth, earliestSnapshotMonth, earliestPayrollMonth]
      .sort((left, right) => left.getTime() - right.getTime())[0];
    const historyLength = Math.max(
      1,
      (currentMonth.getUTCFullYear() - historyStart.getUTCFullYear()) * 12 +
        currentMonth.getUTCMonth() - historyStart.getUTCMonth() + 1,
    );
    const moneyFlowHistory = Array.from({ length: historyLength }, (_, offset) =>
      this.buildMoneyFlow(
        transactions,
        addMonths(historyStart, offset),
        snapshotInvestmentFlows,
        payrollContext,
      ),
    ).reverse();
    const moneyFlow = moneyFlowHistory[0];
    const previousMoneyFlow = moneyFlowHistory[1];
    const income = moneyFlow.externalIncome;
    const spending = moneyFlow.actualSpending;
    const previousIncome = previousMoneyFlow?.externalIncome ?? 0;
    const previousSpending = previousMoneyFlow?.actualSpending ?? 0;
    const cashFlow = moneyFlowHistory
      .slice(0, 6)
      .reverse()
      .map((flow) => ({
        month: formatDate(`${flow.month}-01`, { month: "short" }),
        income: flow.externalIncome,
        spending: flow.actualSpending,
      }));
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
    const portfolioSnapshot = this.buildPortfolioSnapshot();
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
        source: row.institution_source === "manual" ? "manual" : "plaid",
        lastSync:
          formatTimestamp(row.last_synced_at, this.timeZone) || "Not synced",
      })),
      subscriptions,
      holdings,
      portfolioSnapshot,
      payroll: this.getPayrollSummary(),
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
      timeline: this.buildTimeline(transactions).events,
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
    const payrollContext = this.buildPayrollContext(transactions);
    const periodRows = transactions.filter((row) => row.date.slice(0, 7) === month);
    const flow = this.buildMoneyFlow(
      transactions,
      parseDate(`${month}-01`),
      this.buildSnapshotInvestmentFlows(),
      payrollContext,
    );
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
      if (!this.plaidConfigured || this.activeSyncs.size) return;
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
          WHERE completed_at IS NOT NULL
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
    for (const timer of this.catchupTimers) clearTimeout(timer);
    this.catchupTimers.clear();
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
  const planMatch = url.pathname.match(/^\/api\/monthly-plans\/(\d{4}-\d{2})$/);
  if (planMatch && method === "GET") return jsonResponse(response, 200, service.getMonthlyPlan(planMatch[1]));
  if (planMatch && method === "PUT") {
    const body = await readJsonBody(request);
    return jsonResponse(response, 200, service.saveMonthlyPlan(planMatch[1], body.items));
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
  if (method === "GET" && url.pathname === "/api/investment-activity") {
    return jsonResponse(response, 200, service.getInvestmentActivity(url.searchParams.get("offset") ?? 0, url.searchParams.get("limit") ?? 50));
  }
  if (method === "GET" && url.pathname === "/api/subscriptions") {
    return jsonResponse(response, 200, service.getSnapshot().subscriptions);
  }
  if (method === "GET" && url.pathname === "/api/insights") {
    return jsonResponse(response, 200, service.getSnapshot().insights);
  }
  if (method === "GET" && url.pathname === "/api/timeline") {
    const offset = Math.max(0, Math.floor(numberFrom(url.searchParams.get("offset") ?? 0)));
    const limit = Math.max(1, Math.min(200, Math.floor(numberFrom(url.searchParams.get("limit") ?? 50, 50))));
    return jsonResponse(response, 200, service.buildTimeline(service.reconcileTransfers(service.getTransactionRows()), offset, limit));
  }
  if (method === "POST" && url.pathname === "/api/plaid/link-token") {
    return jsonResponse(response, 200, await service.createLinkToken(await readJsonBody(request)));
  }
  if (method === "POST" && url.pathname === "/api/plaid/update-complete") {
    const body = await readJsonBody(request);
    return jsonResponse(response, 200, await service.completeLinkUpdate(body.institutionId));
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
  if (method === "POST" && url.pathname === "/api/manual/holdings/import") {
    const body = await readJsonBody(request);
    return jsonResponse(response, 200, service.importManualHoldings(body));
  }
  if (method === "POST" && url.pathname === "/api/manual/payroll/import") {
    const body = await readJsonBody(request);
    return jsonResponse(response, 200, service.importPayrollStatements(body));
  }
  const payrollImportMatch = url.pathname.match(/^\/api\/manual\/payroll\/imports\/([^/]+)$/);
  if (method === "DELETE" && payrollImportMatch) {
    return jsonResponse(
      response,
      200,
      service.deletePayrollImport(decodeURIComponent(payrollImportMatch[1])),
    );
  }
  const manualAccountMatch = url.pathname.match(/^\/api\/manual\/accounts\/([^/]+)$/);
  if (method === "DELETE" && manualAccountMatch) {
    return jsonResponse(
      response,
      200,
      service.deleteManualAccount(decodeURIComponent(manualAccountMatch[1])),
    );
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
