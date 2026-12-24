"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, LoaderCircle, ShieldCheck } from "lucide-react";
import { usePlaidLink } from "react-plaid-link";
import { Card } from "@/components/ui/card";
import {
  clearPlaidLinkSession,
  completePlaidLink,
  readPlaidLinkSession,
  type PlaidLinkSession,
} from "@/lib/plaid-client";

type OAuthState = "preparing" | "syncing" | "complete" | "error";

export function PlaidOAuthReturn() {
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<OAuthState>("preparing");
  const [message, setMessage] = useState("Resuming the secure Plaid connection…");
  const openRequested = useRef(true);
  const sessionRef = useRef<PlaidLinkSession | null>(null);

  const receivedRedirectUri = useMemo(() => {
    if (typeof window === "undefined") return undefined;
    const relayed = new URLSearchParams(window.location.search).get("received");
    return relayed || window.location.href;
  }, []);

  const onSuccess = useCallback(async (publicToken: string | null) => {
    setState("syncing");
    setMessage("Account authorized. Running the first local synchronization…");
    try {
      if (!sessionRef.current) throw new Error("The temporary Plaid session was not found. Start again from Local setup.");
      await completePlaidLink(sessionRef.current, publicToken);
      setState("complete");
      setMessage("Connection complete. Returning to your local setup page…");
      window.setTimeout(() => {
        window.location.replace("/setup");
      }, 900);
    } catch (error) {
      setState("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "The account was authorized, but synchronization did not finish.",
      );
    }
  }, []);

  const { open, ready } = usePlaidLink({
    token,
    receivedRedirectUri,
    onSuccess,
    onExit: (error) => {
      clearPlaidLinkSession();
      if (error) {
        setState("error");
        setMessage(
          error.display_message ||
            "Plaid could not resume the institution connection.",
        );
      }
    },
  });

  useEffect(() => {
    const currentUrl = new URL(window.location.href);
    const localHost = ["127.0.0.1", "localhost"].includes(
      currentUrl.hostname.toLowerCase(),
    );
    if (!localHost && currentUrl.searchParams.has("oauth_state_id")) {
      const localReturn = new URL("http://127.0.0.1:3000/oauth");
      localReturn.searchParams.set("received", currentUrl.href);
      window.location.replace(localReturn.href);
      return;
    }

    const session = readPlaidLinkSession();
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!session) {
        setState("error");
        setMessage(
          "The temporary Plaid session was not found. Return to Local setup and start the connection again.",
        );
        openRequested.current = false;
        return;
      }
      sessionRef.current = session;
      setToken(session.linkToken);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (ready && token && openRequested.current) {
      openRequested.current = false;
      open();
    }
  }, [open, ready, token]);

  const Icon =
    state === "complete"
      ? CheckCircle2
      : state === "error"
        ? CircleAlert
        : LoaderCircle;

  return (
    <main className="grid min-h-screen place-items-center bg-[#f6f4ef] p-5">
      <Card className="w-full max-w-lg p-7 text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#edf4ee] text-[#168467]">
          <Icon
            className={`size-6 ${state === "preparing" || state === "syncing" ? "animate-spin" : ""}`}
          />
        </div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#168467]">
          <ShieldCheck className="size-4" />
          Secure OAuth return
        </p>
        <h1 className="mt-2 text-2xl font-bold text-[#10233f]">
          {state === "error" ? "Connection needs attention" : "Finishing your connection"}
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#6e7a89]">{message}</p>
        {state === "error" ? (
          <a
            href="/setup"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-[#10233f] px-4 text-sm font-semibold text-white"
          >
            Return to Local setup
          </a>
        ) : null}
      </Card>
    </main>
  );
}
