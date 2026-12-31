"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getGatewayClient, toConsoleApiError } from "../lib/gateway";

export type BadgeState = "checking" | "ok" | "unavailable" | "offline";

export interface HealthSnapshot {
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

export function useGatewayHealth() {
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

  return { health, checking, checkHealth };
}
