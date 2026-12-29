"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getGatewayClient, toConsoleApiError } from "../lib/gateway";
import { Spinner } from "./Spinner";

type BadgeState = "checking" | "ok" | "unavailable" | "offline";

interface HealthSnapshot {
  gateway: BadgeState;
  engine: BadgeState;
  endpoint: string;
  detail: string;
  checkedAt: string | null;
}

const INITIAL_HEALTH: HealthSnapshot = {
  gateway: "checking",
  engine: "checking",
  endpoint: "Checking gateway endpoint…",
  detail: "Probing GET /health on the configured gateway.",
  checkedAt: null,
};

const BADGE_STYLES: Record<BadgeState, string> = {
  checking: "border-slate-700 bg-slate-900/80 text-slate-300",
  ok: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
  unavailable: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  offline: "border-red-500/40 bg-red-500/10 text-red-300",
};

const DOT_STYLES: Record<BadgeState, string> = {
  checking: "animate-pulse bg-slate-400",
  ok: "bg-emerald-400",
  unavailable: "bg-amber-400",
  offline: "bg-red-500",
};

function ShieldMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="h-5 w-5 text-emerald-400"
      aria-hidden="true"
    >
      <path
        d="M12 3l7 3v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9 12l2 2 4-4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatusBadge({
  label,
  state,
  title,
}: {
  label: string;
  state: BadgeState;
  title: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${BADGE_STYLES[state]}`}
      title={title}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[state]}`}
        aria-hidden="true"
      />
      <span className="font-medium text-slate-300">{label}</span>
      <span className="font-mono font-semibold">
        {state === "checking" ? "checking…" : state}
      </span>
    </span>
  );
}

export function StatusBar() {
  const [health, setHealth] = useState<HealthSnapshot>(INITIAL_HEALTH);
  const [checking, setChecking] = useState(false);
  const requestIdRef = useRef(0);

  const checkHealth = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setChecking(true);

    const { client, configError } = getGatewayClient();
    if (!client) {
      if (requestId === requestIdRef.current) {
        setHealth({
          gateway: "offline",
          engine: "offline",
          endpoint: "Invalid gateway configuration",
          detail: configError
            ? `${configError.code}: ${configError.message}`
            : "Gateway client configuration is invalid.",
          checkedAt: new Date().toLocaleTimeString(),
        });
        setChecking(false);
      }
      return;
    }

    const endpoint = client.baseUrl;
    setHealth((previous) => ({ ...previous, endpoint }));

    try {
      const result = await client.health();
      if (requestId !== requestIdRef.current) {
        return;
      }
      const gateway: BadgeState =
        result.status === "ok" ? "ok" : "unavailable";
      const engine: BadgeState =
        result.engine === "ok"
          ? "ok"
          : result.engine === "unavailable"
            ? "unavailable"
            : "offline";
      setHealth({
        gateway,
        engine,
        endpoint,
        detail:
          gateway === "ok"
            ? engine === "ok"
              ? "Gateway and engine are healthy."
              : "Gateway is reachable, but the engine health probe is not ok."
            : `Gateway reported status "${result.status}".`,
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      const apiError = toConsoleApiError(error);
      setHealth({
        gateway: apiError.status === 0 ? "offline" : "unavailable",
        engine: "offline",
        endpoint,
        detail:
          apiError.status === 0
            ? `${apiError.code}: ${apiError.message}`
            : `${apiError.code} (HTTP ${apiError.status}): ${apiError.message}`,
        checkedAt: new Date().toLocaleTimeString(),
      });
    } finally {
      if (requestId === requestIdRef.current) {
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const intervalId = window.setInterval(() => {
      void checkHealth();
    }, 15_000);
    return () => {
      window.clearInterval(intervalId);
      requestIdRef.current += 1;
    };
  }, [checkHealth]);

  const lastChecked = health.checkedAt
    ? `Last checked ${health.checkedAt}. ${health.detail}`
    : health.detail;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-400/10">
            <ShieldMark />
          </span>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight text-white">
                SolGuard
              </span>
              <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500">
                Console
              </span>
            </div>
            <code
              className="block truncate text-xs text-slate-400"
              title={health.endpoint}
            >
              {health.endpoint}
            </code>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label="Gateway"
            state={health.gateway}
            title={lastChecked}
          />
          <StatusBadge
            label="Engine"
            state={health.engine}
            title={lastChecked}
          />
          <button
            type="button"
            onClick={() => void checkHealth()}
            disabled={checking}
            className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {checking ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path
                  d="M20 11a8 8 0 1 0-2.34 6.34M20 4v7h-7"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            Refresh
          </button>
        </div>
      </div>
    </header>
  );
}
