"use client";

import { financeApiBase, financeApiEnabled } from "./use-finance-data";

export const PLAID_LINK_TOKEN_STORAGE_KEY = "finance-os:plaid-link-token";

export async function exchangePlaidPublicToken(publicToken: string | null) {
  if (!financeApiEnabled || !publicToken) {
    throw new Error("Plaid did not return a public connection token.");
  }

  const response = await fetch(`${financeApiBase}/api/plaid/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ publicToken }),
  });
  if (!response.ok) {
    let message = "Plaid connected, but the first data sync did not finish.";
    try {
      const body = (await response.json()) as { title?: string };
      if (body.title) message = body.title;
    } catch {
      // Keep the safe user-facing fallback when no JSON error is available.
    }
    throw new Error(message);
  }

  window.localStorage.removeItem(PLAID_LINK_TOKEN_STORAGE_KEY);
}
