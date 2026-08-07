export type CsvRecord = Record<string, string>;

export type CsvColumnMapping = {
  date: string;
  description: string;
  amount: string;
  debit: string;
  credit: string;
  category: string;
  sourceId: string;
};

export type CsvAmountConvention =
  | "expenses-negative"
  | "expenses-positive"
  | "debit-credit";

export type NormalizedCsvTransaction = {
  date: string;
  description: string;
  amount: number;
  category?: string;
  sourceId?: string;
  sourceRow: number;
};

export type NormalizedCsvResult = {
  transactions: NormalizedCsvTransaction[];
  errors: Array<{ row: number; message: string }>;
};

export type HoldingsCsvColumnMapping = {
  asOfDate: string;
  institution: string;
  accountName: string;
  accountMask: string;
  accountType: string;
  positionType: string;
  symbol: string;
  description: string;
  quantity: string;
  price: string;
  marketValue: string;
  costBasis: string;
  totalGain: string;
  gainPercent: string;
};

export type NormalizedHolding = {
  symbol: string;
  name: string;
  positionType: string;
  value: number;
  quantity: number | null;
  price: number | null;
  costBasis: number | null;
  totalGain: number | null;
  gainPercent: number | null;
};

export type NormalizedInvestmentAccount = {
  name: string;
  mask: string;
  type: string;
  balance: number;
  holdings: NormalizedHolding[];
};

export type NormalizedHoldingsResult = {
  institutionName: string;
  snapshotDate: string;
  accounts: NormalizedInvestmentAccount[];
  holdingCount: number;
  totalBalance: number;
  errors: Array<{ row: number; message: string }>;
  warnings: string[];
};

export const PAYROLL_CSV_SCHEMA_VERSION = "finance-os-payroll-v1" as const;
export const PAYROLL_CSV_HEADERS = [
  "schema_version",
  "statement_id",
  "employer",
  "pay_date",
  "period_start",
  "period_end",
  "pay_frequency",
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
  "source_file",
  "source_document_sha256",
] as const;

const PAYROLL_NUMERIC_HEADERS = PAYROLL_CSV_HEADERS.slice(7, 39);

export type NormalizedPayrollStatement = {
  schema_version: typeof PAYROLL_CSV_SCHEMA_VERSION;
  statement_id: string;
  employer: string;
  pay_date: string;
  period_start: string;
  period_end: string;
  pay_frequency: string;
  base_salary: number;
  stock_award_income: number;
  other_earnings: number;
  total_earnings: number;
  federal_income_tax: number;
  social_security_tax: number;
  medicare_tax: number;
  wa_cares_tax: number;
  total_taxes: number;
  hsa_employee_contribution: number;
  employee_life_insurance: number;
  long_term_disability_imputed_income: number;
  espp_contribution: number;
  total_benefits: number;
  retirement_401k_pretax: number;
  retirement_401k_roth: number;
  total_retirement: number;
  imputed_life_insurance: number;
  espp_disqualifying_disposition: number;
  employer_401k_match: number;
  employer_hsa_contribution: number;
  stock_award_taxes_offset: number;
  long_term_disability_offset: number;
  stock_award_income_offset: number;
  total_other_deductions: number;
  federal_taxable_wages: number;
  net_pay: number;
  employee_direct_investments: number;
  employer_direct_investments: number;
  stock_award_net_value: number;
  wealth_received: number;
  paystub_reconciliation_difference: number;
  source_file: string;
  source_document_sha256: string;
};

export type NormalizedPayrollResult = {
  statements: NormalizedPayrollStatement[];
  errors: Array<{ row: number; message: string }>;
  firstPayDate: string | null;
  lastPayDate: string | null;
  totalEarnings: number;
  totalTaxes: number;
  netPay: number;
  employeeDirectInvestments: number;
  employerDirectInvestments: number;
  stockAwardNetValue: number;
  wealthReceived: number;
};

export function parseCsv(text: string) {
  const input = String(text || "").replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(input);
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (!quoted && character === delimiter) {
      row.push(field.trim());
      field = "";
      continue;
    }
    if (!quoted && (character === "\n" || character === "\r")) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some((value) => value !== "")) matrix.push(row);
      row = [];
      field = "";
      continue;
    }
    field += character;
  }
  row.push(field.trim());
  if (row.some((value) => value !== "")) matrix.push(row);

  if (matrix.length < 2) {
    throw new Error("The CSV needs a header row and at least one data row.");
  }
  const headers = makeUniqueHeaders(matrix[0]);
  const records = matrix
    .slice(1)
    .map((values) =>
      Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
    )
    .filter((record) => Object.values(record).some((value) => value !== ""));
  if (!records.length) throw new Error("The CSV does not contain data rows.");
  return { headers, records, delimiter };
}

export function detectCsvMapping(headers: string[]): CsvColumnMapping {
  const find = (...candidates: string[]) => {
    const exact = headers.find((header) => candidates.includes(normalizeHeader(header)));
    if (exact) return exact;
    return headers.find((header) =>
      candidates.some((candidate) => normalizeHeader(header).includes(candidate)),
    ) ?? "";
  };
  return {
    date: find("date", "transactiondate", "posteddate", "postingdate"),
    description: find(
      "description",
      "merchant",
      "name",
      "transactiondescription",
      "details",
      "memo",
    ),
    amount: find("amount", "transactionamount"),
    debit: find("debit", "withdrawal", "charge"),
    credit: find("credit", "deposit"),
    category: find("category", "type"),
    sourceId: find("transactionid", "id", "reference", "referencenumber"),
  };
}

export function detectHoldingsCsvMapping(
  headers: string[],
): HoldingsCsvColumnMapping {
  const find = (...candidates: string[]) => {
    const exact = headers.find((header) => candidates.includes(normalizeHeader(header)));
    if (exact) return exact;
    return headers.find((header) =>
      candidates.some((candidate) => normalizeHeader(header).includes(candidate)),
    ) ?? "";
  };
  return {
    asOfDate: find("asofdate", "snapshotdate", "date"),
    institution: find("institution", "institutionname", "financialinstitution"),
    accountName: find("accountname", "accounttitle", "investmentaccount"),
    accountMask: find("accountmask", "lastfour", "accountlastfour", "accountnumber"),
    accountType: find("accounttype", "registration", "accountregistration"),
    positionType: find("positiontype", "securitytype", "assettype"),
    symbol: find("symbol", "ticker", "cusip"),
    description: find("description", "securityname", "holdingname"),
    quantity: find("quantity", "shares", "units"),
    price: find("price", "currentprice", "lastprice"),
    marketValue: find("marketvalue", "currentvalue", "positionvalue"),
    costBasis: find("costbasis", "totalcostbasis"),
    totalGain: find("totalgainloss", "totalgain", "unrealizedgainloss"),
    gainPercent: find(
      "totalgainlosspercentpct",
      "totalgainlosspercent",
      "gainpercent",
      "unrealizedgainpercent",
    ),
  };
}

export function detectAmountConvention(mapping: CsvColumnMapping): CsvAmountConvention {
  return mapping.debit && mapping.credit ? "debit-credit" : "expenses-negative";
}

export function normalizeCsvTransactions(
  records: CsvRecord[],
  mapping: CsvColumnMapping,
  convention: CsvAmountConvention,
): NormalizedCsvResult {
  const transactions: NormalizedCsvTransaction[] = [];
  const errors: Array<{ row: number; message: string }> = [];
  records.forEach((record, index) => {
    const sourceRow = index + 2;
    const date = normalizeCsvDate(record[mapping.date]);
    const description = String(record[mapping.description] || "").trim();
    let amount: number | null;
    if (convention === "debit-credit") {
      const debit = parseCsvAmount(record[mapping.debit]);
      const credit = parseCsvAmount(record[mapping.credit]);
      amount = (credit == null ? 0 : Math.abs(credit)) - (debit == null ? 0 : Math.abs(debit));
      if (debit == null && credit == null) amount = null;
    } else {
      amount = parseCsvAmount(record[mapping.amount]);
      if (amount != null && convention === "expenses-positive") amount *= -1;
    }
    if (!date || !description || amount == null || !Number.isFinite(amount)) {
      const missing = [
        !date ? "date" : "",
        !description ? "description" : "",
        amount == null || !Number.isFinite(amount) ? "amount" : "",
      ].filter(Boolean);
      errors.push({ row: sourceRow, message: `Missing or invalid ${missing.join(", ")}.` });
      return;
    }
    transactions.push({
      date,
      description,
      amount: Math.round(amount * 100) / 100,
      category: mapping.category ? String(record[mapping.category] || "").trim() || undefined : undefined,
      sourceId: mapping.sourceId ? String(record[mapping.sourceId] || "").trim() || undefined : undefined,
      sourceRow,
    });
  });
  return { transactions, errors };
}

export function normalizeHoldingsCsv(
  records: CsvRecord[],
  mapping: HoldingsCsvColumnMapping,
  defaults: { institutionName?: string; snapshotDate?: string } = {},
): NormalizedHoldingsResult {
  const errors: Array<{ row: number; message: string }> = [];
  const warnings: string[] = [];
  const groups = new Map<
    string,
    {
      institution: string;
      snapshotDate: string;
      name: string;
      mask: string;
      type: string;
      rawBalance: number;
      pendingAdjustment: number;
      holdings: Map<string, NormalizedHolding>;
    }
  >();

  records.forEach((record, index) => {
    const sourceRow = index + 2;
    const institution = String(
      (mapping.institution ? record[mapping.institution] : "") ||
        defaults.institutionName ||
        "",
    ).trim();
    const snapshotDate = normalizeCsvDate(
      (mapping.asOfDate ? record[mapping.asOfDate] : "") || defaults.snapshotDate,
    );
    const accountName = String(
      mapping.accountName ? record[mapping.accountName] || "" : "",
    ).trim();
    const accountMask = String(
      mapping.accountMask ? record[mapping.accountMask] || "" : "",
    )
      .replace(/\D/g, "")
      .slice(-4);
    const accountType = String(
      mapping.accountType ? record[mapping.accountType] || "investment" : "investment",
    ).trim() || "investment";
    const rawPositionType = String(
      mapping.positionType ? record[mapping.positionType] || "security" : "security",
    ).trim();
    const symbol = String(mapping.symbol ? record[mapping.symbol] || "" : "")
      .trim()
      .toUpperCase();
    const description = String(
      mapping.description ? record[mapping.description] || "" : "",
    ).trim();
    const value = parseCsvAmount(
      mapping.marketValue ? record[mapping.marketValue] : undefined,
    );
    const evidence = `${rawPositionType} ${symbol} ${description}`.toUpperCase();
    const pending = evidence.includes("PENDING");
    const cash =
      !pending &&
      (evidence.includes("CASH") ||
        evidence.includes("MONEY MARKET") ||
        symbol === "FCASH");

    const missing = [
      !institution ? "institution" : "",
      !snapshotDate ? "snapshot date" : "",
      !accountName ? "account name" : "",
      value == null || !Number.isFinite(value) ? "market value" : "",
      !pending && !cash && !symbol && !description ? "symbol or description" : "",
    ].filter(Boolean);
    if (missing.length) {
      errors.push({ row: sourceRow, message: `Missing or invalid ${missing.join(", ")}.` });
      return;
    }

    const groupKey = `${institution.toLowerCase()}|${accountName.toLowerCase()}|${accountMask}`;
    const group = groups.get(groupKey) ?? {
      institution,
      snapshotDate: snapshotDate as string,
      name: accountName,
      mask: accountMask,
      type: accountType,
      rawBalance: 0,
      pendingAdjustment: 0,
      holdings: new Map<string, NormalizedHolding>(),
    };
    if (group.snapshotDate !== snapshotDate) {
      errors.push({
        row: sourceRow,
        message: `Account ${accountName} contains more than one snapshot date.`,
      });
      return;
    }
    group.rawBalance += value as number;
    if (pending) {
      group.pendingAdjustment += value as number;
      groups.set(groupKey, group);
      return;
    }

    const positionType = cash ? "cash" : rawPositionType.toLowerCase() || "security";
    const holdingSymbol = symbol || (cash ? "CASH" : "—");
    const holdingName = description || (cash ? "Cash" : holdingSymbol);
    const quantity = parseOptionalNumber(
      mapping.quantity ? record[mapping.quantity] : undefined,
    );
    const price = parseOptionalNumber(mapping.price ? record[mapping.price] : undefined);
    const costBasis = parseOptionalNumber(
      mapping.costBasis ? record[mapping.costBasis] : undefined,
    );
    const totalGain = parseOptionalNumber(
      mapping.totalGain ? record[mapping.totalGain] : undefined,
    );
    const gainPercent = parseOptionalNumber(
      mapping.gainPercent ? record[mapping.gainPercent] : undefined,
    );
    const holdingKey = `${positionType}|${holdingSymbol}|${holdingName.toLowerCase()}`;
    const prior = group.holdings.get(holdingKey);
    if (prior) {
      prior.value += value as number;
      prior.quantity = addNullable(prior.quantity, quantity);
      prior.costBasis = addNullable(prior.costBasis, costBasis);
      prior.totalGain = addNullable(prior.totalGain, totalGain);
      if (price != null) prior.price = price;
      prior.gainPercent =
        prior.costBasis != null && prior.costBasis > 0
          ? ((prior.value - prior.costBasis) / prior.costBasis) * 100
          : gainPercent;
    } else {
      group.holdings.set(holdingKey, {
        symbol: holdingSymbol,
        name: holdingName,
        positionType,
        value: value as number,
        quantity,
        price,
        costBasis,
        totalGain,
        gainPercent,
      });
    }
    groups.set(groupKey, group);
  });

  const accountGroups = Array.from(groups.values());
  const institutionNames = Array.from(
    new Set(accountGroups.map((group) => group.institution)),
  );
  const snapshotDates = Array.from(
    new Set(accountGroups.map((group) => group.snapshotDate)),
  );
  if (institutionNames.length > 1) {
    warnings.push("Only one institution can be imported at a time.");
  }
  if (snapshotDates.length > 1) {
    warnings.push("Only one snapshot date can be imported at a time.");
  }

  const accounts = accountGroups.map((group) => {
    const holdings = Array.from(group.holdings.values());
    if (group.pendingAdjustment !== 0) {
      const cashHolding = holdings.find((holding) => holding.positionType === "cash");
      if (cashHolding) {
        cashHolding.value += group.pendingAdjustment;
        cashHolding.name = `${cashHolding.name} (net of pending)`;
      } else {
        holdings.push({
          symbol: "PENDING",
          name: "Cash / pending adjustment",
          positionType: "cash",
          value: group.pendingAdjustment,
          quantity: null,
          price: null,
          costBasis: null,
          totalGain: null,
          gainPercent: null,
        });
      }
    }
    return {
      name: group.name,
      mask: group.mask,
      type: group.type,
      balance: Math.round(group.rawBalance * 100) / 100,
      holdings: holdings.map((holding) => ({
        ...holding,
        value: Math.round(holding.value * 100) / 100,
      })),
    };
  });
  const totalBalance = accounts.reduce((sum, account) => sum + account.balance, 0);
  return {
    institutionName: institutionNames.length === 1 ? institutionNames[0] : "",
    snapshotDate: snapshotDates.length === 1 ? snapshotDates[0] : "",
    accounts,
    holdingCount: accounts.reduce(
      (sum, account) => sum + account.holdings.length,
      0,
    ),
    totalBalance: Math.round(totalBalance * 100) / 100,
    errors,
    warnings,
  };
}

export function normalizePayrollCsv(
  records: CsvRecord[],
  headers: string[],
): NormalizedPayrollResult {
  const errors: Array<{ row: number; message: string }> = [];
  const missingHeaders = PAYROLL_CSV_HEADERS.filter((header) => !headers.includes(header));
  if (missingHeaders.length) {
    errors.push({
      row: 1,
      message: `Missing payroll columns: ${missingHeaders.join(", ")}.`,
    });
  }
  const statements: NormalizedPayrollStatement[] = [];
  if (!missingHeaders.length) {
    records.forEach((record, index) => {
      const row = index + 2;
      const schema = String(record.schema_version || "").trim();
      const statementId = String(record.statement_id || "").trim().toLowerCase();
      const employer = String(record.employer || "").trim();
      const payDate = normalizeCsvDate(record.pay_date);
      const periodStart = normalizeCsvDate(record.period_start);
      const periodEnd = normalizeCsvDate(record.period_end);
      const payFrequency = String(record.pay_frequency || "").trim().toLowerCase();
      const sourceFile = String(record.source_file || "").trim();
      const sourceHash = String(record.source_document_sha256 || "").trim().toLowerCase();
      const numbers: Record<string, number> = {};
      const invalidNumericFields: string[] = [];
      for (const field of PAYROLL_NUMERIC_HEADERS) {
        const value = parseCsvAmount(record[field]);
        if (value == null || !Number.isFinite(value)) {
          invalidNumericFields.push(field);
        } else {
          numbers[field] = roundCurrency(value);
        }
      }
      const identityErrors: string[] = [];
      if (schema !== PAYROLL_CSV_SCHEMA_VERSION) identityErrors.push("schema version");
      if (!/^payroll:[a-f0-9]{32,64}$/.test(statementId)) identityErrors.push("statement ID");
      if (!employer) identityErrors.push("employer");
      if (!payDate) identityErrors.push("pay date");
      if (!periodStart) identityErrors.push("period start");
      if (!periodEnd) identityErrors.push("period end");
      if (!payFrequency) identityErrors.push("pay frequency");
      if (!sourceFile) identityErrors.push("source file");
      if (sourceHash && !/^[a-f0-9]{64}$/.test(sourceHash)) identityErrors.push("source hash");
      if (identityErrors.length || invalidNumericFields.length) {
        errors.push({
          row,
          message: `Missing or invalid ${[
            ...identityErrors,
            ...invalidNumericFields.map((field) => field.replaceAll("_", " ")),
          ].join(", ")}.`,
        });
        return;
      }
      if ((periodStart as string) > (periodEnd as string)) {
        errors.push({ row, message: "The pay period start is after its end." });
        return;
      }
      const negativeField = PAYROLL_NUMERIC_HEADERS.find(
        (field) => field !== "paystub_reconciliation_difference" && numbers[field] < 0,
      );
      if (negativeField) {
        errors.push({
          row,
          message: `${negativeField.replaceAll("_", " ")} cannot be negative.`,
        });
        return;
      }
      const checks: Array<[string, number, number]> = [
        [
          "total earnings",
          numbers.total_earnings,
          numbers.base_salary + numbers.stock_award_income + numbers.other_earnings,
        ],
        [
          "total taxes",
          numbers.total_taxes,
          numbers.federal_income_tax + numbers.social_security_tax +
            numbers.medicare_tax + numbers.wa_cares_tax,
        ],
        [
          "total benefits",
          numbers.total_benefits,
          numbers.hsa_employee_contribution + numbers.employee_life_insurance +
            numbers.espp_contribution - numbers.long_term_disability_imputed_income,
        ],
        [
          "total retirement",
          numbers.total_retirement,
          numbers.retirement_401k_pretax + numbers.retirement_401k_roth,
        ],
        [
          "total other deductions",
          numbers.total_other_deductions,
          numbers.long_term_disability_offset + numbers.stock_award_income_offset -
            numbers.stock_award_taxes_offset,
        ],
        [
          "net pay",
          numbers.net_pay,
          numbers.total_earnings - numbers.total_taxes - numbers.total_benefits -
            numbers.total_retirement - numbers.total_other_deductions,
        ],
        [
          "employee direct investments",
          numbers.employee_direct_investments,
          numbers.hsa_employee_contribution + numbers.espp_contribution +
            numbers.retirement_401k_pretax + numbers.retirement_401k_roth,
        ],
        [
          "employer direct investments",
          numbers.employer_direct_investments,
          numbers.employer_401k_match + numbers.employer_hsa_contribution,
        ],
        [
          "stock award net value",
          numbers.stock_award_net_value,
          numbers.stock_award_income - numbers.stock_award_taxes_offset,
        ],
        [
          "wealth received",
          numbers.wealth_received,
          numbers.net_pay + numbers.employee_direct_investments +
            numbers.employer_direct_investments + numbers.stock_award_net_value,
        ],
      ];
      const failedCheck = checks.find(
        ([, supplied, expected]) => Math.abs(roundCurrency(supplied - expected)) > 0.05,
      );
      if (failedCheck || Math.abs(numbers.paystub_reconciliation_difference) > 0.05) {
        errors.push({
          row,
          message: failedCheck
            ? `${failedCheck[0]} does not reconcile within five cents.`
            : "The paystub reconciliation difference exceeds five cents.",
        });
        return;
      }
      statements.push({
        schema_version: PAYROLL_CSV_SCHEMA_VERSION,
        statement_id: statementId,
        employer,
        pay_date: payDate as string,
        period_start: periodStart as string,
        period_end: periodEnd as string,
        pay_frequency: payFrequency,
        ...numbers,
        source_file: sourceFile,
        source_document_sha256: sourceHash,
      } as NormalizedPayrollStatement);
    });
  }
  const payDates = statements.map((statement) => statement.pay_date).sort();
  const sum = (field: keyof NormalizedPayrollStatement) =>
    roundCurrency(
      statements.reduce(
        (total, statement) => total + Number(statement[field] || 0),
        0,
      ),
    );
  return {
    statements,
    errors,
    firstPayDate: payDates[0] || null,
    lastPayDate: payDates.at(-1) || null,
    totalEarnings: sum("total_earnings"),
    totalTaxes: sum("total_taxes"),
    netPay: sum("net_pay"),
    employeeDirectInvestments: sum("employee_direct_investments"),
    employerDirectInvestments: sum("employer_direct_investments"),
    stockAwardNetValue: sum("stock_award_net_value"),
    wealthReceived: sum("wealth_received"),
  };
}

export function normalizeCsvDate(value: string | undefined) {
  const input = String(value || "").trim();
  if (!input) return null;
  const iso = input.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) return validIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const us = input.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (us) {
    const rawYear = Number(us[3]);
    const year = rawYear < 100 ? (rawYear >= 70 ? 1900 + rawYear : 2000 + rawYear) : rawYear;
    return validIsoDate(year, Number(us[1]), Number(us[2]));
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  return [
    parsed.getUTCFullYear(),
    String(parsed.getUTCMonth() + 1).padStart(2, "0"),
    String(parsed.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function roundCurrency(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseCsvAmount(value: string | undefined) {
  const input = String(value || "").trim();
  if (!input) return null;
  const parenthetical = /^\(.*\)$/.test(input);
  const debitSuffix = /\bDR\b/i.test(input);
  const creditSuffix = /\bCR\b/i.test(input);
  const normalized = input
    .replace(/[,$£€\s]/g, "")
    .replace(/[()]/g, "")
    .replace(/\b(?:CR|DR)\b/gi, "");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  if (parenthetical || debitSuffix) return -Math.abs(parsed);
  if (creditSuffix) return Math.abs(parsed);
  return parsed;
}

function parseOptionalNumber(value: string | undefined) {
  const input = String(value || "").trim();
  if (!input) return null;
  return parseCsvAmount(input);
}

function addNullable(left: number | null, right: number | null) {
  if (left == null && right == null) return null;
  return (left ?? 0) + (right ?? 0);
}

function detectDelimiter(input: string) {
  const firstRecord = input.split(/\r?\n/, 1)[0] ?? "";
  const candidates = [",", "\t", ";"];
  return candidates
    .map((delimiter) => ({ delimiter, count: countOutsideQuotes(firstRecord, delimiter) }))
    .sort((a, b) => b.count - a.count)[0]?.delimiter ?? ",";
}

function countOutsideQuotes(value: string, target: string) {
  let count = 0;
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '"') quoted = !quoted;
    else if (!quoted && value[index] === target) count += 1;
  }
  return count;
}

function makeUniqueHeaders(values: string[]) {
  const seen = new Map<string, number>();
  return values.map((value, index) => {
    const base = String(value || `Column ${index + 1}`).trim() || `Column ${index + 1}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return occurrence ? `${base} (${occurrence + 1})` : base;
  });
}

function normalizeHeader(value: string) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function validIsoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
