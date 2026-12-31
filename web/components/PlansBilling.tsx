"use client";

import { useState, type FormEvent } from "react";
import type { BillingStatus } from "@solguard/sdk";
import {
  getGatewayClient,
  toConsoleApiError,
  type ConsoleApiError,
} from "../lib/gateway";

const PRO_FEATURES = [
  "Higher gateway rate limits",
  "Priority RPC enrichment",
  "API key SLA",
  "Dodo Payments test-mode checkout",
];

const FREE_FEATURES = [
  "Offline transaction decoding and 8-rule risk engine",
  "Configurable local gateway rate limits",
  "Optional SOLANA_RPC_URL simulation on the engine",
  "No payment method required",
];

function resolveCheckoutUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

interface PlansBillingProps {
  apiKey?: string;
}

export function PlansBilling({ apiKey = "" }: PlansBillingProps) {
  const checkoutUrl = resolveCheckoutUrl(
    process.env.NEXT_PUBLIC_DODO_CHECKOUT_URL,
  );
  const guidanceId = "dodo-checkout-guidance";
  const [accountId, setAccountId] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [billingStatus, setBillingStatus] = useState<BillingStatus | null>(
    null,
  );
  const [lookupError, setLookupError] = useState<ConsoleApiError | null>(null);

  async function handleCheckStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookupLoading) {
      return;
    }

    const trimmedAccountId = accountId.trim();
    setBillingStatus(null);
    setLookupError(null);
    if (trimmedAccountId.length === 0) {
      setLookupError({
        status: 400,
        code: "invalid_account_id",
        message: "Enter an account ID to check plan status.",
      });
      return;
    }

    const { client, configError } = getGatewayClient(apiKey);
    if (!client) {
      setLookupError(
        configError ?? {
          status: 0,
          code: "invalid_base_url",
          message: "Gateway client could not be configured.",
        },
      );
      return;
    }

    setLookupLoading(true);
    try {
      const nextStatus = await client.billingStatus(trimmedAccountId);
      setBillingStatus(nextStatus);
    } catch (error) {
      setLookupError(toConsoleApiError(error));
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <section
      aria-labelledby="plans-billing-heading"
      data-testid="plans-billing"
      className="min-w-0 rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-[0_1px_2px_rgba(17,17,17,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="plans-billing-heading"
            className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#666666]"
          >
            Plans &amp; Billing
          </h2>
          <span className="rounded-full border border-[#e5e7eb] bg-[#fafafa] px-2 py-0.5 text-[10.5px] font-medium text-[#666666]">
            Test Mode / Preview
          </span>
        </div>
        <p className="text-[10.5px] leading-4 text-[#8a8a8a]">
          Optional — the console and Free tier work without payment keys.
        </p>
      </div>

      <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:gap-3">
        <article className="min-w-0 rounded-lg border border-[#e5e7eb] bg-[#fafafa] p-2 sm:p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold tracking-tight text-[#111111]">
              Free
            </h3>
            <span className="font-mono text-xs tabular-nums text-[#555555]">
              $0
            </span>
          </div>
          <p className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#8a8a8a]">
            Local / Developer
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-[11px] leading-4 text-[#444444] sm:text-xs sm:leading-5">
            {FREE_FEATURES.map((feature) => (
              <li key={feature} className="flex min-w-0 gap-1.5">
                <span aria-hidden="true" className="text-[#8a8a8a]">
                  &#8226;
                </span>
                <span className="min-w-0 break-words">{feature}</span>
              </li>
            ))}
          </ul>
        </article>

        <article className="min-w-0 rounded-lg border border-[#d1d5db] bg-white p-2 ring-1 ring-[#111111]/5 sm:p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold tracking-tight text-[#111111]">
              Pro
            </h3>
            <span className="rounded-full border border-[#e5e7eb] bg-[#fafafa] px-1.5 py-0.5 text-[9.5px] font-medium text-[#555555] sm:px-2 sm:text-[10.5px]">
              Test Mode
            </span>
          </div>
          <p className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#8a8a8a]">
            Preview tier
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-[11px] leading-4 text-[#444444] sm:text-xs sm:leading-5">
            {PRO_FEATURES.map((feature) => (
              <li key={feature} className="flex min-w-0 gap-1.5">
                <span aria-hidden="true" className="text-[#8a8a8a]">
                  &#8226;
                </span>
                <span className="min-w-0 break-words">{feature}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2.5 flex flex-col gap-1.5 sm:mt-3.5 sm:gap-2">
            {checkoutUrl ? (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 w-full items-center justify-center rounded-md bg-[#111111] px-1 py-1 text-center text-[10px] font-semibold leading-4 text-white transition-colors duration-150 hover:bg-[#2a2a2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white sm:w-auto sm:self-start sm:px-3 sm:text-xs"
              >
                Continue to Test-Mode Checkout
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-describedby={guidanceId}
                className="inline-flex min-h-8 w-full cursor-not-allowed items-center justify-center rounded-md border border-[#e5e7eb] bg-[#f3f4f6] px-1 py-1 text-center text-[10px] font-medium leading-4 text-[#8a8a8a] sm:w-auto sm:self-start sm:px-3 sm:text-xs"
              >
                Upgrade to Pro (Test Mode)
              </button>
            )}
            <p
              id={guidanceId}
              className="break-words text-[10px] leading-4 text-[#8a8a8a] sm:text-[11px] sm:leading-5"
            >
              {checkoutUrl
                ? "Opens the configured public Dodo Payments test-mode checkout link. No real charges are made in Test Mode / Preview."
                : "Test-mode checkout is not configured. Set NEXT_PUBLIC_DODO_CHECKOUT_URL in web/ to enable the upgrade link."}
            </p>
          </div>
        </article>
      </div>

      <div
        aria-labelledby="check-plan-status-heading"
        className="mt-3 min-w-0 border-t border-[#f0f0f0] pt-3"
      >
        <div className="flex min-w-0 flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h3
              id="check-plan-status-heading"
              className="text-[12.5px] font-semibold text-[#111111]"
            >
              Check Plan Status
            </h3>
            <p className="mt-0.5 max-w-md text-[10.5px] leading-4 text-[#8a8a8a] sm:text-[11px] sm:leading-5">
              Look up an account_id&apos;s live plan through the gateway. Uses
              the in-memory API key if entered; keys and account IDs are never
              persisted.
            </p>
          </div>

          <form
            onSubmit={handleCheckStatus}
            className="flex w-full min-w-0 flex-row items-end gap-2 lg:w-auto lg:max-w-xl"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1 lg:flex-none">
              <label
                htmlFor="billing-account-id"
                className="text-[10.5px] font-medium text-[#666666]"
              >
                Account ID
              </label>
              <input
                id="billing-account-id"
                name="account_id"
                type="text"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                maxLength={256}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="acct_..."
                className="h-8 min-w-0 w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 font-mono text-[11px] text-[#111111] placeholder:text-[#9ca3af] transition-colors duration-150 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10 sm:h-9 sm:text-xs lg:w-56"
              />
            </div>
            <button
              type="submit"
              disabled={lookupLoading}
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-md bg-[#111111] px-2.5 text-[11px] font-semibold text-white transition-colors duration-150 hover:bg-[#2a2a2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:bg-[#e5e7eb] disabled:text-[#8a8a8a] sm:h-9 sm:px-3 sm:text-xs"
            >
              {lookupLoading ? "Checking..." : "Check Plan Status"}
            </button>
          </form>
        </div>

        <div aria-live="polite" className="mt-2.5 min-w-0">
          {billingStatus ? (
            <div
              role="status"
              data-testid="billing-status-result"
              className="flex flex-wrap items-center gap-2 text-xs text-[#555555]"
            >
              <span>Plan status:</span>
              <span
                data-testid="billing-plan-badge"
                className="rounded-full border border-[#111111] bg-[#111111] px-2 py-0.5 text-[10.5px] font-semibold text-white"
              >
                {billingStatus.plan === "pro" ? "Pro" : "Free"}
              </span>
              <span
                data-testid="billing-status-badge"
                className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                  billingStatus.status === "active"
                    ? "border-[#111111] bg-[#111111] text-white"
                    : "border-[#d1d5db] bg-white text-[#555555]"
                }`}
              >
                {billingStatus.status === "active" ? "active" : "cancelled"}
              </span>
            </div>
          ) : null}
          {lookupError ? (
            <p
              role="alert"
              data-testid="billing-status-error"
              className="min-w-0 break-words rounded-md border border-[#e5e7eb] bg-[#fafafa] px-2.5 py-2 text-[11px] font-medium leading-5 text-[#111111]"
            >
              {lookupError.status === 401
                ? "Unauthorized (401). Enter a valid API key in the Evaluate Playground if API_KEYS_SHA256 is configured, then check plan status again."
                : lookupError.message}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
