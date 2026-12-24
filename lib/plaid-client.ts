"use client";

import { financeApiBase, financeApiEnabled } from "./use-finance-data";

export const PLAID_LINK_TOKEN_STORAGE_KEY = "finance-os:plaid-link-token";

export type PlaidLinkMode = "bank" | "investments" | "update";
export type PlaidLinkSession = {
  linkToken: string;
  mode: PlaidLinkMode;
  institutionId?: string;
  expiresAt: number;
};

export function savePlaidLinkSession(session: PlaidLinkSession) {
  // Only the short-lived Link token and routing metadata are stored for OAuth.
  // Public/access tokens and API credentials are never persisted in a browser.
  window.localStorage.setItem(PLAID_LINK_TOKEN_STORAGE_KEY, JSON.stringify(session));
}

export function clearPlaidLinkSession() {
  window.localStorage.removeItem(PLAID_LINK_TOKEN_STORAGE_KEY);
}

export function readPlaidLinkSession(): PlaidLinkSession | null {
  try {
    const session = JSON.parse(window.localStorage.getItem(PLAID_LINK_TOKEN_STORAGE_KEY) || "null") as PlaidLinkSession | null;
    if (session?.linkToken && ["bank", "investments", "update"].includes(session.mode) && (session.mode !== "update" || session.institutionId) && session.expiresAt > Date.now()) return session;
  } catch {
    // Old or malformed sessions are discarded instead of replayed.
  }
  clearPlaidLinkSession();
  return null;
}

export async function completePlaidLink(session: PlaidLinkSession, publicToken: string | null) {
  if (!financeApiEnabled || (session.mode !== "update" && !publicToken)) throw new Error("Plaid did not return a public connection token.");

  try {
    const updating = session.mode === "update";
    const response = await fetch(`${financeApiBase}/api/plaid/${updating ? "update-complete" : "exchange"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updating ? { institutionId: session.institutionId } : { publicToken }),
    });
    if (!response.ok) {
      let message = "Plaid authorized the connection, but the data sync did not finish. Check Local setup before creating another connection.";
      try {
        const body = (await response.json()) as { title?: string };
        if (body.title) message = body.title;
      } catch {
        // Keep the safe user-facing fallback when no JSON error is available.
      }
      throw new Error(message);
    }
  } finally {
    clearPlaidLinkSession();
  }
}
