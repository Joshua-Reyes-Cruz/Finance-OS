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
    throw new Error("The CSV needs a header row and at least one transaction row.");
  }
  const headers = makeUniqueHeaders(matrix[0]);
  const records = matrix
    .slice(1)
    .map((values) =>
      Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
    )
    .filter((record) => Object.values(record).some((value) => value !== ""));
  if (!records.length) throw new Error("The CSV does not contain transaction rows.");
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
