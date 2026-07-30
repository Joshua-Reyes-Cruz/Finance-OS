"use client";

import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarClock,
  CreditCard,
  Landmark,
  LayoutDashboard,
  Lightbulb,
  Menu,
  ReceiptText,
  Repeat2,
  Search,
  Settings2,
  SlidersHorizontal,
  TrendingUp,
  WalletCards,
  X,
} from "lucide-react";
import { useState } from "react";
import { PlaidConnectButton } from "./plaid-connect-button";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";
import {
  financeApiEnabled,
  useSetupStatus,
} from "@/lib/use-finance-data";

const navItems = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/accounts", label: "Accounts", icon: Landmark },
  { href: "/transactions", label: "Transactions", icon: ReceiptText },
  { href: "/spending", label: "Spending", icon: BarChart3 },
  { href: "/investments", label: "Investments", icon: TrendingUp },
  { href: "/planning", label: "Planning", icon: SlidersHorizontal },
  { href: "/timeline", label: "Timeline", icon: CalendarClock },
  { href: "/subscriptions", label: "Subscriptions", icon: Repeat2 },
  { href: "/insights", label: "Insights", icon: Lightbulb },
  { href: "/setup", label: "Local setup", icon: Settings2 },
];

export function FinanceShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { data: setup, isError: setupOffline } = useSetupStatus();
  const dataMode = !financeApiEnabled
    ? "Demo data"
    : setup?.liveDataReady
      ? setup.connectionMode === "real"
        ? "Real local data"
        : "Sandbox data"
      : setupOffline
        ? "Local API offline"
        : setup?.connectionMode === "real"
          ? "Real-data setup"
          : "Sandbox setup";
  const dataHealth = !financeApiEnabled
    ? "Explore safely with realistic sample accounts. Your local data is never sent to this demo."
    : setup?.liveDataReady
      ? `${setup.connectedAccounts} ${setup.connectionMode === "real" ? "real" : "Sandbox"} accounts connected. Last sync ${setup.lastSync ?? "is pending"}.`
      : setupOffline
        ? "The dashboard cannot reach your local API. Open Local setup to diagnose it."
        : "The local stack is ready for your first Plaid connection.";

  return (
    <div className="min-h-screen bg-[#f6f4ef]">
      {mobileNavOpen ? (
        <button
          className="fixed inset-0 z-30 bg-[#10233f]/25 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[232px] flex-col overflow-y-auto border-r bg-[#fbfaf7] p-4 transition-transform lg:translate-x-0",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center gap-3 px-3">
          <div className="grid size-9 place-items-center rounded-xl bg-[#10233f] text-white">
            <WalletCards className="size-5" />
          </div>
          <div>
            <p className="text-[17px] font-bold tracking-tight">Finance OS</p>
            <p className="text-[11px] font-medium text-[#7c8793]">PERSONAL CONTROL CENTER</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X className="size-5" />
          </Button>
        </div>

        <nav className="mt-5 space-y-1" aria-label="Primary">
          {navItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  "relative flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#596778] transition-colors",
                  active
                    ? "bg-[#edf4ee] text-[#10233f]"
                    : "hover:bg-[#f1f3ef] hover:text-[#10233f]",
                )}
              >
                {active ? (
                  <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[#168467]" />
                ) : null}
                <Icon className={cn("size-[18px]", active && "text-[#168467]")} />
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="mt-auto rounded-xl border bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#10233f]">Data health</span>
            <span className="size-2 rounded-full bg-[#168467]" />
          </div>
          <p className="mt-2 text-xs leading-5 text-[#75808d]">
            {dataHealth}
          </p>
        </div>
      </aside>

      <main className="min-w-0 lg:pl-[232px]">
        <header className="sticky top-0 z-20 border-b bg-[#f6f4ef]/95 backdrop-blur">
          <div className="flex h-[72px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="size-5" />
            </Button>
            <div className="relative hidden max-w-sm flex-1 sm:block">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7c8793]" />
              <input
                className="h-10 w-full rounded-lg border bg-white pl-9 pr-3 text-sm placeholder:text-[#8f99a4] focus:border-[#168467] focus:outline-none focus:ring-2 focus:ring-[#168467]/15"
                placeholder="Search any transaction"
                aria-label="Search any transaction"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && event.currentTarget.value) {
                    window.location.href = `/transactions?q=${encodeURIComponent(event.currentTarget.value)}`;
                  }
                }}
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Badge className="hidden gap-2 sm:inline-flex">
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    setupOffline ? "bg-[#c84c58]" : "bg-[#168467]",
                  )}
                />
                {dataMode}
              </Badge>
              <PlaidConnectButton />
            </div>
          </div>
        </header>

        <div className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mb-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-3xl font-bold tracking-[-0.035em] text-[#10233f] sm:text-4xl">
                  {title}
                </h1>
                {description ? (
                  <p className="mt-2 text-sm text-[#6e7a89]">{description}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#6e7a89]">
                <CreditCard className="size-4 text-[#168467]" />
                {!financeApiEnabled
                  ? "Demo snapshot · Jul 28"
                  : setup?.lastSync
                    ? `Last sync ${setup.lastSync}`
                    : "Local data · waiting for first sync"}
              </div>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
