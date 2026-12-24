"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CircleAlert,
  CloudOff,
  Database,
  ExternalLink,
  KeyRound,
  Laptop,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import { FinanceShell } from "@/components/finance-shell";
import { PlaidConnectButton } from "@/components/plaid-connect-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  financeApiBase,
  financeApiEnabled,
  invalidateAllFinanceData,
  useFinanceData,
  useSetupStatus,
} from "@/lib/use-finance-data";
import { cn, formatCurrency } from "@/lib/utils";

export function SetupView() {
  const queryClient = useQueryClient();
  const {
    data: status,
    isError,
    refetch,
  } = useSetupStatus();
  const { data: financeData } = useFinanceData();
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const localMode = financeApiEnabled;
  const realMode = status?.connectionMode === "real";
  const coverage = status?.dataCoverage;

  const checks = [
    {
      title: "Local API",
      detail: "The Node service is running inside the same local app.",
      complete: Boolean(status?.apiReady),
      icon: Laptop,
    },
    {
      title: "SQLite",
      detail: "The private local database is ready to store normalized finance data.",
      complete: Boolean(status?.databaseReady),
      icon: Database,
    },
    {
      title: "Plaid credentials",
      detail: realMode
        ? "Client ID, Production secret, and real-data acknowledgement are present."
        : "Client ID and Sandbox secret are present without exposing their values.",
      complete: Boolean(status?.plaidConfigured),
      icon: KeyRound,
    },
    ...(realMode
      ? [
          {
            title: "OAuth return",
            detail: status?.oauthConfigured
              ? "An HTTPS return address is included in new Plaid Link sessions."
              : "Optional for desktop institutions; required by some OAuth institutions.",
            complete: Boolean(status?.oauthConfigured),
            icon: ShieldCheck,
          },
        ]
      : []),
    {
      title: "Institution connected",
      detail: `${status?.connectedInstitutions ?? 0} institutions and ${status?.connectedAccounts ?? 0} accounts linked.`,
      complete: (status?.connectedInstitutions ?? 0) > 0,
      icon: WalletCards,
    },
    {
      title: "Initial sync verified",
      detail: status?.lastSync
        ? `Latest successful sync: ${status.lastSync}.`
        : status?.liveDataReady
          ? "Local account and transaction data is available. Open Transactions for institution-level diagnostics."
        : "Balances and transactions will verify after the first connection.",
      complete: Boolean(status?.liveDataReady),
      icon: RefreshCw,
    },
  ];

  async function syncNow() {
    if (!financeApiEnabled) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      const response = await fetch(`${financeApiBase}/api/sync/plaid`, {
        method: "POST",
      });
      if (!response.ok) throw new Error("The refresh did not finish.");
      const result = (await response.json()) as {
        institutions: number;
        added: number;
        modified: number;
        removed: number;
        failedInstitutions: number;
        attentionInstitutions: number;
        failures: Array<{ institution: string; code: string }>;
      };
      const attention = result.failedInstitutions + result.attentionInstitutions;
      setSyncMessage(
        attention
          ? `Sync finished · ${result.added} new · ${attention} institution${attention === 1 ? "" : "s"} need attention${result.failures[0] ? ` · ${result.failures[0].institution}: ${result.failures[0].code}` : ""}. Open Transactions for the full pipeline report.`
          : `Synced ${result.institutions} institution${result.institutions === 1 ? "" : "s"} · ${result.added} new · ${result.modified} updated.`,
      );
      await invalidateAllFinanceData(queryClient);
    } catch {
      setSyncMessage("Refresh failed. Check the API output for the institution that needs attention.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <FinanceShell
      title="Local setup"
      description="Sandbox and real accounts use separate local vaults with independently encrypted Plaid tokens."
    >
      <Card className="overflow-hidden bg-[#10233f] p-6 text-white">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#8ed9bc]">
              <ShieldCheck className="size-5" />
              Local-first privacy boundary
            </div>
            <h2 className="mt-3 max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl">
              Your API, database, Plaid tokens, and financial records stay on your computer.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#c3ced9]">
              The dashboard and API run in one Node process. Plaid access tokens are encrypted before SQLite writes them, and the app listens only on this computer.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9fb0c2]">
              Current mode
            </p>
            <p className="mt-2 text-2xl font-bold">
              {status?.connectionMode === "real"
                ? status.liveDataReady
                  ? "Real local data"
                  : "Real-data setup"
                : status?.liveDataReady
                  ? "Sandbox local data"
                : localMode && !isError
                    ? "Sandbox setup"
                    : "Hosted demo"}
            </p>
            <p className="mt-2 text-xs leading-5 text-[#c3ced9]">
              {status?.plaidConfigured
                ? `Plaid ${status.plaidEnvironment} credentials detected in the ${(status.storageProfile ?? "local vault").toLowerCase()}.`
                : localMode
                  ? realMode
                    ? "Add your Plaid Production secret and acknowledge real-data mode in .env.local."
                    : "Add your Plaid Sandbox keys to .env.local."
                  : "No real account data is connected to this hosted demo."}
            </p>
          </div>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_.78fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Readiness checklist</h2>
              <p className="mt-1 text-xs text-[#7b8792]">
                This page never returns or displays secret values.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={!localMode}
            >
              <RefreshCw className="size-4" />
              Recheck
            </Button>
          </div>
          <div className="mt-5 divide-y">
            {checks.map((check, index) => {
              const Icon = check.icon;
              return (
                <div key={check.title} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
                  <div
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full",
                      check.complete
                        ? "bg-[#e3f1e8] text-[#168467]"
                        : "bg-[#f1f3ef] text-[#72808d]",
                    )}
                  >
                    {check.complete ? <Check className="size-4" /> : <Icon className="size-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-[#f1f3ef] text-[10px] font-bold text-[#607080]">
                        {index + 1}
                      </span>
                      <h3 className="text-sm font-semibold">{check.title}</h3>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-[#71808e]">{check.detail}</p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide",
                      check.complete
                        ? "bg-[#edf4ee] text-[#168467]"
                        : "bg-[#f1f3ef] text-[#7d8894]",
                    )}
                  >
                    {check.complete ? "Ready" : "Waiting"}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-5">
            <PlaidConnectButton />
            <PlaidConnectButton mode="investments" disabled={!status?.investmentLinkEnabled} />
            <Button
              variant="outline"
              size="sm"
              onClick={syncNow}
              disabled={!status?.plaidConfigured || (status?.connectedInstitutions ?? 0) === 0 || syncing}
            >
              {syncing ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Sync now
            </Button>
            {syncMessage ? (
              <p className="basis-full pt-2 text-xs text-[#607080]">{syncMessage}</p>
            ) : null}
            <p className="basis-full text-xs leading-5 text-[#71808e]">
              Investment-only Link uses the Investments product, so supported brokerage and retirement institutions can be selected without requiring bank Transactions. {status?.investmentLinkEnabled ? "Investment Link is enabled." : "Enable FINANCE_OS_PLAID_INVESTMENTS_ENABLED=true only after obtaining Production access and reviewing Plaid billing."} {status?.investmentHistoryEnabled ? "Investment activity sync is enabled." : "Investment transaction history is a separate opt-in: FINANCE_OS_PLAID_INVESTMENT_HISTORY_ENABLED=true."}
            </p>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold">
            {realMode ? "Real-data start" : "Three-minute Sandbox start"}
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#7b8792]">
            Run these from the Finance OS repository. Keep the secret in <code>.env.local</code>, never in chat or source control.
          </p>
          <ol className="mt-5 space-y-4">
            {[
              ["Install the project", "npm ci"],
              ["Create the local credential file", "npm run setup"],
              [
                realMode
                  ? "Paste your Production secret and acknowledgement"
                  : "Paste your Plaid Client ID and Sandbox secret",
                realMode
                  ? "PLAID_PRODUCTION_SECRET=…  FINANCE_OS_REAL_DATA_ACK=I_UNDERSTAND"
                  : "PLAID_CLIENT_ID=…  PLAID_SANDBOX_SECRET=…",
              ],
              [
                "Start Finance OS",
                realMode ? "START_REAL_DATA.cmd" : "START_FINANCE_OS.cmd",
              ],
              ["Open the app", "http://localhost:3000/setup"],
            ].map(([title, command], index) => (
              <li key={title} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#edf4ee] text-xs font-bold text-[#168467]">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{title}</p>
                  <code className="mt-1 block overflow-x-auto rounded-md bg-[#f1f3ef] px-3 py-2 text-xs text-[#435368]">
                    {command}
                  </code>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-5 rounded-lg border border-[#e7d2ad] bg-[#fff9ed] p-4">
            <div className="flex items-center gap-2 text-[#a46725]">
              {realMode ? <CircleAlert className="size-4" /> : <KeyRound className="size-4" />}
              <p className="text-xs font-semibold uppercase tracking-wide">
                {realMode ? "Real financial data" : "Sandbox sign-in"}
              </p>
            </div>
            <p className="mt-2 text-sm font-semibold">
              {realMode
                ? "Use only Plaid Link or your institution’s OAuth page"
                : "user_good / pass_good"}
            </p>
            <p className="mt-1 text-xs leading-5 text-[#806b53]">
              {realMode
                ? "Finance OS does not ask for or store your bank password. Real records are written only to the isolated real-data vault."
                : "These are Plaid’s fake institution credentials. They are not your Plaid API keys."}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-3 text-xs font-semibold text-[#168467]">
            <a
              href="https://dashboard.plaid.com/developers/keys"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1"
            >
              Plaid keys <ExternalLink className="size-3.5" />
            </a>
            <a
              href={realMode ? "https://plaid.com/docs/link/oauth/" : "https://plaid.com/docs/sandbox/"}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1"
            >
              {realMode ? "OAuth guide" : "Sandbox guide"} <ExternalLink className="size-3.5" />
            </a>
          </div>
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b bg-[#fbfcfa] px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">Historical data coverage</h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-[#74808d]">
              This reports what is actually stored locally. A 730-day request is the target; each institution decides how much history it can return.
            </p>
          </div>
          <span className="rounded-full bg-[#edf4ee] px-3 py-1.5 text-xs font-semibold text-[#168467]">
            Requesting {coverage?.configuredHistoryDays ?? status?.configuredHistoryDays ?? 730} days · Plaid maximum
          </span>
        </div>

        <div className="grid sm:grid-cols-2 xl:grid-cols-5">
          <CoverageMetric
            label="Transactions stored"
            value={(coverage?.storedTransactions ?? 0).toLocaleString()}
            detail={`${(coverage?.postedTransactions ?? 0).toLocaleString()} posted · ${(coverage?.pendingTransactions ?? 0).toLocaleString()} pending`}
          />
          <CoverageMetric
            label="Oldest transaction"
            value={formatCoverageDate(coverage?.oldestTransactionDate)}
            detail={coverage?.newestTransactionDate ? `Newest: ${formatCoverageDate(coverage.newestTransactionDate)}` : "Waiting for transaction sync"}
          />
          <CoverageMetric
            label="Transaction calendar span"
            value={coverage?.calendarSpanDays ? `${coverage.calendarSpanDays.toLocaleString()} days` : "No history yet"}
            detail={`${coverage?.calendarMonths ?? 0} distinct calendar months stored`}
          />
          <CoverageMetric
            label="Net-worth observations"
            value={`${coverage?.balanceSnapshotDays ?? 0} day${coverage?.balanceSnapshotDays === 1 ? "" : "s"}`}
            detail={coverage?.oldestBalanceSnapshotDate ? `Observed since ${formatCoverageDate(coverage.oldestBalanceSnapshotDate)}` : "Begins with the first local balance sync"}
          />
          <CoverageMetric
            label="Payroll statements"
            value={(coverage?.payrollStatementCount ?? 0).toLocaleString()}
            detail={coverage?.oldestPayrollDate ? `${coverage.payrollMonths} months · ${formatCoverageDate(coverage.oldestPayrollDate)} to ${formatCoverageDate(coverage.newestPayrollDate)}` : "Import from Money Flow for gross-pay detail"}
          />
          <CoverageMetric
            label="Investment activity"
            value={(coverage?.investmentTransactionCount ?? 0).toLocaleString()}
            detail={coverage?.oldestInvestmentTransactionDate ? `${formatCoverageDate(coverage.oldestInvestmentTransactionDate)} to ${formatCoverageDate(coverage.newestInvestmentTransactionDate ?? undefined)}` : status?.investmentHistoryEnabled ? "Waiting for supported investment history" : "Optional connection history is disabled"}
          />
        </div>

        {coverage?.institutions.length ? (
          <div className="border-t px-5 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#74808d]">
              Coverage by institution
            </p>
            <div className="mt-3 divide-y rounded-xl border">
              {coverage.institutions.map((institution) => (
                <div key={institution.id} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6">
                  <div>
                    <p className="font-semibold text-[#10233f]">{institution.institution}</p>
                    <p className="mt-0.5 text-xs text-[#74808d]">
                      {institution.accountCount} account{institution.accountCount === 1 ? "" : "s"} · {institution.transactionCount.toLocaleString()} transactions · {institution.source === "manual" ? "Manual CSV" : "Plaid"}
                    </p>
                    {institution.source === "plaid" && <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2 py-1 text-[10px] font-semibold", institution.tokenState === "stored" ? "bg-[#edf4ee] text-[#168467]" : "bg-[#fff4df] text-[#9a6225]")}>
                        {institution.tokenState === "stored" ? "Encrypted token readable" : institution.tokenState === "key_mismatch" ? "Restore original token key" : "Reauthorization needed"}
                      </span>
                      {institution.tokenState !== "key_mismatch" && <PlaidConnectButton mode="update" institutionId={institution.id} disabled={!status?.plaidConfigured} />}
                    </div>}
                    {institution.investmentAccountCount > 0 && <p className="mt-2 text-xs text-[#74808d]">{institution.investmentTransactionCount.toLocaleString()} investment activities · {institution.investmentState.replaceAll("_", " ")}{institution.investmentErrorCode ? ` · ${institution.investmentErrorCode}` : ""}</p>}
                  </div>
                  <div className="text-xs text-[#526171] sm:text-right">
                    <p className="font-semibold">{institution.calendarSpanDays ? `${institution.calendarSpanDays.toLocaleString()}-day span` : "No transactions yet"}</p>
                    <p className="mt-0.5 text-[#7b8792]">{institution.oldestTransactionDate ? `${formatCoverageDate(institution.oldestTransactionDate)} – ${formatCoverageDate(institution.newestTransactionDate)}` : institution.source === "manual" ? "Import a statement from Transactions" : "Open Transactions to inspect the Plaid pipeline"}</p>
                  </div>
                  <span className={cn(
                    "w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide sm:justify-self-end",
                    institution.source === "manual" || institution.requestedHistoryDays === 730
                      ? "bg-[#edf4ee] text-[#168467]"
                      : "bg-[#fff4df] text-[#9a6225]",
                  )}>
                    {institution.source === "manual"
                      ? "Manual CSV source"
                      : institution.requestedHistoryDays
                      ? `${institution.requestedHistoryDays} days requested`
                      : "Request not recorded"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="border-t border-[#e7d2ad] bg-[#fff9ed] px-5 py-4 text-xs leading-5 text-[#806b53]">
          Repair connection renews an existing Plaid authorization without creating a new Item or deleting local history. It does not increase the original bank-history window. Investment history is separate, may be limited by the institution, and is never counted as bank spending or income. Finance OS never removes a connection automatically.
        </div>
      </Card>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Checking floor</p>
          <p className="mt-2 text-2xl font-bold">
            {financeData.profile.checkingFloor > 0 ? formatCurrency(financeData.profile.checkingFloor) : "Not configured"}
          </p>
          <p className="mt-2 text-xs text-[#7b8792]">Configurable in your local profile</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Encrypted token storage</p>
          <p className="mt-2 text-2xl font-bold">Enabled</p>
          <p className="mt-2 text-xs text-[#7b8792]">
            {status?.storageProfile ?? "Separate local SQLite and encryption-key files"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#71808e]">Local application access</p>
          <p className="mt-2 text-2xl font-bold">This computer</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-[#7b8792]">
            <CloudOff className="size-3.5 text-[#168467]" />
            Loopback-only; an optional HTTPS OAuth return is configured separately
          </p>
        </Card>
      </div>

      {isError && localMode ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#e5b7bc] bg-[#fffafa] p-4 text-sm text-[#8b3b44]">
          <CircleAlert className="mt-0.5 size-5 shrink-0" />
          The local API is not responding. Stop the terminal with Ctrl+C, then run <code className="font-semibold">npm run dev</code> again.
        </div>
      ) : null}
    </FinanceShell>
  );
}

function CoverageMetric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="border-b p-5 last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0 xl:border-b-0 xl:border-r xl:last:border-r-0">
      <p className="text-xs font-medium text-[#71808e]">{label}</p>
      <p className="mt-2 text-xl font-bold tracking-tight text-[#10233f]">{value}</p>
      <p className="mt-1 text-xs leading-5 text-[#7b8792]">{detail}</p>
    </div>
  );
}

function formatCoverageDate(value?: string | null) {
  if (!value) return "Waiting for sync";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}
