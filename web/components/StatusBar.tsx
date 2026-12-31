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

const DOT_STYLES: Record<BadgeState, string> = {
  checking: "animate-pulse bg-[#9ca3af]",
  ok: "bg-emerald-500",
  unavailable: "bg-amber-500",
  offline: "bg-red-500",
};

function ShieldMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="h-4 w-4 text-white"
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
      className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#fafafa] px-2 py-1 text-[10px] leading-none text-[#111111] sm:gap-1.5 sm:px-2.5 sm:text-[11px]"
      title={title}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_STYLES[state]}`}
        aria-hidden="true"
      />
      <span className="font-medium text-[#666666]">{label}</span>
      <span className="font-mono font-semibold text-[#111111]">
        {state === "checking" ? "…" : state}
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
    <header className="sticky top-0 z-30 border-b border-[#e5e7eb] bg-white">
      <div className="mx-auto flex min-h-14 w-full max-w-[1400px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 sm:px-6 lg:flex-nowrap lg:py-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#111111]">
            <ShieldMark />
          </span>
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#111111]">
              SolGuard
            </span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a8a8a] sm:inline">
              Console
            </span>
            <code
              className="hidden max-w-[220px] truncate border-l border-[#e5e7eb] pl-2.5 font-mono text-[11px] text-[#8a8a8a] xl:block"
              title={health.endpoint}
            >
              {health.endpoint}
            </code>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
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
            aria-label="Refresh"
            title="Refresh gateway health"
            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-md border border-[#e5e7eb] bg-white text-[11px] font-medium text-[#444444] transition-colors duration-150 hover:border-[#c7cbd1] hover:bg-[#fafafa] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-2.5"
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
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>
    </header>
  );
}
