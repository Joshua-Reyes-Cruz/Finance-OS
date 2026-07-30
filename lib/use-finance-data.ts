"use client";

import { useQuery } from "@tanstack/react-query";
import { demoSnapshot } from "./demo-data";
import type { FinanceSnapshot, SetupStatus } from "./types";

export const financeApiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
export const financeApiEnabled =
  process.env.NEXT_PUBLIC_FINANCE_API === "true" ||
  Boolean(process.env.NEXT_PUBLIC_API_BASE_URL);

async function getSnapshot(): Promise<FinanceSnapshot> {
  if (!financeApiEnabled) {
    return demoSnapshot;
  }

  const response = await fetch(`${financeApiBase}/api/dashboard`, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error("Finance data is temporarily unavailable.");
  }

  return response.json() as Promise<FinanceSnapshot>;
}

export function useFinanceData() {
  return useQuery({
    queryKey: ["finance-snapshot"],
    queryFn: getSnapshot,
    placeholderData: demoSnapshot,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

async function getTransactions() {
  if (!financeApiEnabled) return demoSnapshot.transactions;
  const response = await fetch(`${financeApiBase}/api/transactions`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Transactions are temporarily unavailable.");
  }
  return response.json() as Promise<FinanceSnapshot["transactions"]>;
}

export function useTransactionsData() {
  return useQuery({
    queryKey: ["finance-transactions"],
    queryFn: getTransactions,
    placeholderData: demoSnapshot.transactions,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

async function getSetupStatus(): Promise<SetupStatus> {
  if (!financeApiEnabled) {
    return {
      apiReady: false,
      databaseReady: false,
      plaidConfigured: false,
      plaidEnvironment: "demo",
      connectionMode: "sandbox",
      oauthConfigured: false,
      realDataAcknowledged: true,
      storageProfile: "Hosted demo",
      connectedInstitutions: 0,
      connectedAccounts: 0,
      successfulSyncs: 0,
      failedSyncs: 0,
      lastSync: null,
      liveDataReady: false,
      dataMode: "demo",
    };
  }

  const response = await fetch(`${financeApiBase}/api/setup/status`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Local Finance OS setup could not be reached.");
  }
  return response.json() as Promise<SetupStatus>;
}

export function useSetupStatus() {
  return useQuery({
    queryKey: ["finance-setup-status"],
    queryFn: getSetupStatus,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}
