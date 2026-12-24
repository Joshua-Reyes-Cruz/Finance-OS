"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, BriefcaseBusiness, LoaderCircle, Plus, RefreshCw, X } from "lucide-react";
import { usePlaidLink } from "react-plaid-link";
import { Button } from "@/components/ui/button";
import {
  financeApiBase,
  financeApiEnabled,
  useSetupStatus,
} from "@/lib/use-finance-data";
import {
  clearPlaidLinkSession,
  completePlaidLink,
  savePlaidLinkSession,
  type PlaidLinkMode,
  type PlaidLinkSession,
} from "@/lib/plaid-client";

export function PlaidConnectButton({ mode = "bank", institutionId, disabled = false }: { mode?: PlaidLinkMode; institutionId?: string; disabled?: boolean } = {}) {
  const { data: setup } = useSetupStatus();
  const [token, setToken] = useState<string | null>(null);
  const [showDemoHelp, setShowDemoHelp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openRequested = useRef(false);
  const sessionRef = useRef<PlaidLinkSession | null>(null);

  const onSuccess = useCallback(
    async (publicToken: string | null) => {
      setLoading(true);
      try {
        const session = sessionRef.current;
        if (!session) throw new Error("The temporary connection session was lost. Try again from Local setup.");
        await completePlaidLink(session, publicToken);
        window.location.reload();
      } catch (syncError) {
        setLoading(false);
        setError(
          syncError instanceof Error
            ? syncError.message
            : "The account could not be synchronized.",
        );
      }
    },
    [],
  );

  const { open, ready } = usePlaidLink({
    token,
    onSuccess,
    onExit: () => {
      openRequested.current = false;
      sessionRef.current = null;
      clearPlaidLinkSession();
      setLoading(false);
      setToken(null);
    },
  });

  useEffect(() => {
    if (ready && openRequested.current) {
      openRequested.current = false;
      open();
    }
  }, [open, ready]);

  async function beginConnection() {
    if (!financeApiEnabled) {
      setShowDemoHelp(true);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${financeApiBase}/api/plaid/link-token`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ mode, institutionId }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => ({})) as { title?: string };
        throw new Error(problem.title || "Plaid is not ready yet. Check the local setup page and credentials.");
      }
      const body = (await response.json()) as {
        linkToken?: string;
        expiration?: string | null;
        connectionMode?: "sandbox" | "real";
      };
      if (!body.linkToken) {
        throw new Error("Plaid did not return a connection token.");
      }
      const expiry = body.expiration ? Date.parse(body.expiration) : NaN;
      const session = { linkToken: body.linkToken, mode, institutionId, expiresAt: Number.isFinite(expiry) ? expiry : Date.now() + (mode === "update" ? 30 : 240) * 60_000 };
      sessionRef.current = session;
      savePlaidLinkSession(session);
      setToken(body.linkToken);
      openRequested.current = true;
    } catch (connectionError) {
      setLoading(false);
      setError(
        connectionError instanceof Error
          ? connectionError.message
          : "Plaid could not be reached.",
      );
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant={mode === "bank" ? "default" : "outline"}
        onClick={beginConnection}
        disabled={loading || disabled}
      >
        {loading ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          mode === "update" ? <RefreshCw className="size-4" /> : mode === "investments" ? <BriefcaseBusiness className="size-4" /> : <Plus className="size-4" />
        )}
        {loading
          ? "Preparing Plaid…"
          : mode === "update"
            ? "Repair connection"
            : mode === "investments"
              ? "Connect investment account"
          : setup?.connectionMode === "real"
            ? "Connect real account"
            : "Connect account"}
      </Button>

      {showDemoHelp || error ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#10233f]/30 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-title"
        >
          <div className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#168467]">
                  {error ? <AlertCircle className="size-3.5 text-[#c84c58]" /> : null}
                  {error ? "Setup needs attention" : "Demo mode"}
                </p>
                <h2 id="connect-title" className="mt-2 text-2xl font-semibold">
                  {error ? "The local connection is not ready" : "Plaid is ready to wire up"}
                </h2>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close"
                onClick={() => {
                  setShowDemoHelp(false);
                  setError(null);
                }}
              >
                <X className="size-5" />
              </Button>
            </div>
            <p className="mt-4 text-sm leading-6 text-[#6e7a89]">
              {error ??
                "This hosted build uses realistic demo data. The local version runs the dashboard, encrypted Plaid connection, and SQLite database together with one command. Add Sandbox keys to .env.local, run npm run dev, then connect from the local setup screen."}
            </p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <Button
                variant="outline"
                onClick={() => {
                  setShowDemoHelp(false);
                  setError(null);
                }}
              >
                Continue exploring
              </Button>
              <a
                href="/setup"
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#10233f] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1c3557]"
              >
                Open setup
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
