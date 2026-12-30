import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_GATEWAY_URL,
  SolGuardApiError,
  SolGuardClient,
} from "../dist/index.js";

const SAMPLE_REQUEST = {
  snapshot: {
    signer_pubkey: "11111111111111111111111111111111",
    pre_sol_lamports: 1_000_000_000,
    post_sol_lamports: 1_000_000_000,
    has_incoming_asset_swap: false,
    instructions: [],
    cpi_calls: [],
    closed_token_accounts: [],
  },
  allowlist: [],
};

const SAFE_REPORT = {
  score: 0,
  severity: "Safe",
  findings: [],
};

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

test("simulate() posts the request and returns a validated RiskReport", async () => {
  let capturedUrl;
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080/",
    timeoutMs: 5000,
    fetch: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return jsonResponse(SAFE_REPORT);
    },
  });

  const report = await client.simulate(SAMPLE_REQUEST);

  assert.equal(capturedUrl, "http://gateway.test:8080/v1/simulate");
  assert.equal(capturedInit.method, "POST");
  assert.equal(capturedInit.headers["Content-Type"], "application/json");
  assert.equal(capturedInit.headers.Accept, "application/json");
  assert.equal(capturedInit.body, JSON.stringify(SAMPLE_REQUEST));
  assert.ok(capturedInit.signal instanceof AbortSignal);
  assert.deepEqual(report, SAFE_REPORT);
});

test("decodeEvaluate() posts tx_base64 and returns a validated RiskReport", async () => {
  const decodeRequest = {
    tx_base64: "AQIDBA==",
    allowlist: ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
  };
  let capturedUrl;
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080/",
    timeoutMs: 5000,
    fetch: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return jsonResponse(SAFE_REPORT);
    },
  });

  const report = await client.decodeEvaluate(decodeRequest);

  assert.equal(capturedUrl, "http://gateway.test:8080/v1/decode-evaluate");
  assert.equal(capturedInit.method, "POST");
  assert.equal(capturedInit.headers["Content-Type"], "application/json");
  assert.equal(capturedInit.headers.Accept, "application/json");
  assert.equal(capturedInit.body, JSON.stringify(decodeRequest));
  assert.ok(capturedInit.signal instanceof AbortSignal);
  assert.deepEqual(report, SAFE_REPORT);
});

test("decodeEvaluate() defaults an omitted allowlist to an empty array", async () => {
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async (_url, init) => {
      capturedInit = init;
      return jsonResponse(SAFE_REPORT);
    },
  });

  await client.decodeEvaluate({ tx_base64: "AQIDBA==" });

  assert.equal(
    capturedInit.body,
    JSON.stringify({ tx_base64: "AQIDBA==", allowlist: [] }),
  );
});

test("decodeEvaluate() forwards simulate_rpc: true on the wire", async () => {
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async (_url, init) => {
      capturedInit = init;
      return jsonResponse(SAFE_REPORT);
    },
  });

  await client.decodeEvaluate({
    tx_base64: "AQIDBA==",
    allowlist: [],
    simulate_rpc: true,
  });

  assert.equal(
    capturedInit.body,
    JSON.stringify({
      tx_base64: "AQIDBA==",
      allowlist: [],
      simulate_rpc: true,
    }),
  );
});

test("decodeEvaluate() omits simulate_rpc when false or unset", async () => {
  for (const request of [
    { tx_base64: "AQIDBA==", allowlist: [] },
    { tx_base64: "AQIDBA==", allowlist: [], simulate_rpc: false },
    { tx_base64: "AQIDBA==", allowlist: [], simulate_rpc: undefined },
  ]) {
    let capturedInit;
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      fetch: async (_url, init) => {
        capturedInit = init;
        return jsonResponse(SAFE_REPORT);
      },
    });

    await client.decodeEvaluate(request);

    const body = JSON.parse(capturedInit.body);
    assert.equal(
      body.simulate_rpc,
      undefined,
      `simulate_rpc should be omitted for ${JSON.stringify(request)}`,
    );
    assert.equal(body.tx_base64, "AQIDBA==");
    assert.deepEqual(body.allowlist, []);
  }
});

test("decodeEvaluate() surfaces a 503 rpc_not_configured error", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () =>
      jsonResponse(
        {
          error: {
            code: "rpc_not_configured",
            message:
              "RPC simulation is not configured. Set SOLANA_RPC_URL to enable simulate_rpc.",
          },
        },
        503,
      ),
  });

  await assert.rejects(
    () =>
      client.decodeEvaluate({
        tx_base64: "AQIDBA==",
        allowlist: [],
        simulate_rpc: true,
      }),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.name, "SolGuardApiError");
      assert.equal(error.status, 503);
      assert.equal(error.code, "rpc_not_configured");
      assert.equal(
        error.message,
        "RPC simulation is not configured. Set SOLANA_RPC_URL to enable simulate_rpc.",
      );
      return true;
    },
  );
});

test("decodeEvaluate() surfaces a 400 decoder error with status and gateway code", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () =>
      jsonResponse(
        {
          error: {
            code: "invalid_base64",
            message: "Transaction payload is not valid base64.",
          },
        },
        400,
      ),
  });

  await assert.rejects(
    () => client.decodeEvaluate({ tx_base64: "not-base64!!", allowlist: [] }),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.name, "SolGuardApiError");
      assert.equal(error.status, 400);
      assert.equal(error.code, "invalid_base64");
      assert.equal(error.message, "Transaction payload is not valid base64.");
      return true;
    },
  );
});

test("health() calls GET /health and returns the health payload", async () => {
  let capturedUrl;
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return jsonResponse({
        service: "solguard-gateway",
        status: "ok",
        engine: "ok",
      });
    },
  });

  const health = await client.health();

  assert.equal(capturedUrl, "http://gateway.test:8080/health");
  assert.equal(capturedInit.method, "GET");
  assert.equal(capturedInit.body, undefined);
  assert.equal(capturedInit.headers["Content-Type"], undefined);
  assert.deepEqual(health, {
    service: "solguard-gateway",
    status: "ok",
    engine: "ok",
  });
});

test("simulate() and decodeEvaluate() send X-API-Key when configured", async () => {
  const calls = [];
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    apiKey: "  test-api-key  ",
    fetch: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse(SAFE_REPORT);
    },
  });

  await client.simulate(SAMPLE_REQUEST);
  await client.decodeEvaluate({ tx_base64: "AQIDBA==", allowlist: [] });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "http://gateway.test:8080/v1/simulate");
  assert.equal(calls[0].init.headers["X-API-Key"], "test-api-key");
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.equal(calls[1].url, "http://gateway.test:8080/v1/decode-evaluate");
  assert.equal(calls[1].init.headers["X-API-Key"], "test-api-key");
  assert.equal(calls[1].init.headers["Content-Type"], "application/json");
});

test("X-API-Key is omitted when apiKey is unset, empty, or whitespace", async () => {
  for (const options of [
    {},
    { apiKey: undefined },
    { apiKey: "" },
    { apiKey: "   " },
  ]) {
    const calls = [];
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      ...options,
      fetch: async (url, init) => {
        calls.push({ url, init });
        return jsonResponse(SAFE_REPORT);
      },
    });

    await client.simulate(SAMPLE_REQUEST);
    await client.decodeEvaluate({ tx_base64: "AQIDBA==", allowlist: [] });

    for (const call of calls) {
      assert.equal(
        Object.hasOwn(call.init.headers, "X-API-Key"),
        false,
        `unexpected X-API-Key on ${call.url}`,
      );
    }
  }
});

test("health() never sends X-API-Key even when configured", async () => {
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    apiKey: "test-api-key",
    fetch: async (_url, init) => {
      capturedInit = init;
      return jsonResponse({
        service: "solguard-gateway",
        status: "ok",
        engine: "ok",
      });
    },
  });

  await client.health();

  assert.equal(capturedInit.method, "GET");
  assert.equal(Object.hasOwn(capturedInit.headers, "X-API-Key"), false);
});

test("401 unauthorized responses map to SolGuardApiError without leaking the key", async () => {
  const secret = "super-secret-api-key-value";
  for (const invoke of [
    (client) => client.simulate(SAMPLE_REQUEST),
    (client) =>
      client.decodeEvaluate({ tx_base64: "AQIDBA==", allowlist: [] }),
  ]) {
    let capturedInit;
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      apiKey: secret,
      fetch: async (_url, init) => {
        capturedInit = init;
        return jsonResponse(
          {
            error: {
              code: "unauthorized",
              message: "Missing or invalid API key.",
            },
          },
          401,
        );
      },
    });

    await assert.rejects(
      () => invoke(client),
      (error) => {
        assert.ok(error instanceof SolGuardApiError);
        assert.equal(error.name, "SolGuardApiError");
        assert.equal(error.status, 401);
        assert.equal(error.code, "unauthorized");
        assert.equal(error.message, "Missing or invalid API key.");
        assert.equal(error.message.includes(secret), false);
        return true;
      },
    );
    assert.equal(capturedInit.headers["X-API-Key"], secret);
  }
});

test("simulate() surfaces a 429 rate-limit error with status and gateway code", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () =>
      jsonResponse(
        {
          error: {
            code: "rate_limited",
            message: "Rate limit exceeded. Retry later.",
          },
        },
        429,
        { "Retry-After": "12" },
      ),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.name, "SolGuardApiError");
      assert.equal(error.status, 429);
      assert.equal(error.code, "rate_limited");
      assert.equal(error.message, "Rate limit exceeded. Retry later.");
      return true;
    },
  );
});

test("simulate() surfaces a 502 engine error with status and gateway code", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () =>
      jsonResponse(
        {
          error: {
            code: "engine_unavailable",
            message: "The risk engine is currently unavailable.",
          },
        },
        502,
      ),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 502);
      assert.equal(error.code, "engine_unavailable");
      assert.equal(error.message, "The risk engine is currently unavailable.");
      return true;
    },
  );
});

test("simulate() rejects an invalid JSON success response", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () => new Response("not-json", { status: 200 }),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 200);
      assert.equal(error.code, "invalid_response");
      return true;
    },
  );
});

test("simulate() rejects a JSON response that does not match RiskReport", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () =>
      jsonResponse({ score: 150, severity: "Unknown", findings: "nope" }),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 200);
      assert.equal(error.code, "invalid_response");
      return true;
    },
  );
});

test("simulate() parses RiskReports both with and without optional telemetry", async () => {
  const telemetry = {
    pre_sol_lamports: 1_000_000_000,
    post_sol_lamports: 50_000_000,
    sol_delta_lamports: -950_000_000,
    cpi_programs: ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"],
    instruction_count: 2,
  };
  const telemetryWithTokenDiffs = {
    ...telemetry,
    token_balance_diffs: [
      {
        mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        pre_amount: 1_000_000,
        post_amount: 250_000,
        delta: "-750000",
      },
      {
        mint: "MintLarge1111111111111111111111111111111111",
        pre_amount: 0,
        post_amount: 9_007_199_254_740_992,
        delta: "9007199254740992",
      },
    ],
  };
  const reports = [
    SAFE_REPORT,
    { ...SAFE_REPORT, telemetry },
    { ...SAFE_REPORT, telemetry: telemetryWithTokenDiffs },
  ];

  for (const responseReport of reports) {
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      fetch: async () => jsonResponse(responseReport),
    });
    const report = await client.simulate(SAMPLE_REQUEST);
    assert.deepEqual(report, responseReport);
  }
});

test("simulate() rejects a RiskReport with malformed telemetry", async () => {
  const invalidReports = [
    { ...SAFE_REPORT, telemetry: "not-an-object" },
    {
      ...SAFE_REPORT,
      telemetry: {
        pre_sol_lamports: -1,
        post_sol_lamports: 0,
        sol_delta_lamports: 1,
        cpi_programs: [],
        instruction_count: 0,
      },
    },
    {
      ...SAFE_REPORT,
      telemetry: {
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        sol_delta_lamports: 0,
        cpi_programs: [42],
        instruction_count: 0,
      },
    },
    {
      ...SAFE_REPORT,
      telemetry: {
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        sol_delta_lamports: 0,
        cpi_programs: [],
        instruction_count: 0,
        token_balance_diffs: "not-an-array",
      },
    },
    {
      ...SAFE_REPORT,
      telemetry: {
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        sol_delta_lamports: 0,
        cpi_programs: [],
        instruction_count: 0,
        token_balance_diffs: [
          {
            mint: "MintA",
            pre_amount: 10,
            post_amount: 5,
            delta: -5,
          },
        ],
      },
    },
    {
      ...SAFE_REPORT,
      telemetry: {
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        sol_delta_lamports: 0,
        cpi_programs: [],
        instruction_count: 0,
        token_balance_diffs: [
          {
            mint: "MintB",
            pre_amount: -1,
            post_amount: 5,
            delta: "5",
          },
        ],
      },
    },
    {
      ...SAFE_REPORT,
      telemetry: {
        pre_sol_lamports: 0,
        post_sol_lamports: 0,
        sol_delta_lamports: 0,
        cpi_programs: [],
        instruction_count: 0,
        token_balance_diffs: [
          {
            mint: "MintC",
            pre_amount: 10,
            post_amount: 5,
            delta: "not-a-number",
          },
        ],
      },
    },
  ];

  for (const responseReport of invalidReports) {
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      fetch: async () => jsonResponse(responseReport),
    });
    await assert.rejects(
      () => client.simulate(SAMPLE_REQUEST),
      (error) => {
        assert.ok(error instanceof SolGuardApiError);
        assert.equal(error.status, 200);
        assert.equal(error.code, "invalid_response");
        return true;
      },
    );
  }
});

test("simulate() aborts on timeout and throws a typed timeout error", async () => {
  let aborted = false;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    timeoutMs: 25,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          aborted = true;
          const abortError = new Error("The operation was aborted.");
          abortError.name = "AbortError";
          reject(abortError);
        });
      }),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 0);
      assert.equal(error.code, "timeout");
      assert.match(error.message, /timed out/);
      return true;
    },
  );
  assert.equal(aborted, true);
});

test("simulate() maps transport failure to a typed network error", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () => {
      throw new TypeError("fetch failed");
    },
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 0);
      assert.equal(error.code, "network_error");
      return true;
    },
  );
});

test("non-JSON gateway error responses become typed invalid_response errors", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () => new Response("upstream exploded", { status: 503 }),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 503);
      assert.equal(error.code, "invalid_response");
      return true;
    },
  );
});

test("JSON error responses without a structured envelope become http_error values", async () => {
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async () => jsonResponse({ detail: "unexpected upstream shape" }, 502),
  });

  await assert.rejects(
    () => client.simulate(SAMPLE_REQUEST),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 502);
      assert.equal(error.code, "http_error");
      assert.equal(error.message, "Gateway returned HTTP 502.");
      return true;
    },
  );
});

test("client validates baseUrl and timeout configuration", () => {
  assert.equal(
    new SolGuardClient({ baseUrl: "http://127.0.0.1:9000" }).baseUrl,
    "http://127.0.0.1:9000",
  );

  assert.throws(
    () => new SolGuardClient({ baseUrl: "ftp://gateway.test" }),
    (error) => error instanceof SolGuardApiError && error.code === "invalid_base_url",
  );
  assert.throws(
    () => new SolGuardClient({ baseUrl: "http://user:pass@gateway.test" }),
    (error) => error instanceof SolGuardApiError && error.code === "invalid_base_url",
  );
  assert.throws(
    () => new SolGuardClient({ baseUrl: "http://gateway.test?x=1" }),
    (error) => error instanceof SolGuardApiError && error.code === "invalid_base_url",
  );
  assert.throws(
    () => new SolGuardClient({ baseUrl: "not a url" }),
    (error) => error instanceof SolGuardApiError && error.code === "invalid_base_url",
  );
  assert.throws(
    () =>
      new SolGuardClient({
        baseUrl: "http://gateway.test",
        timeoutMs: 0,
      }),
    (error) => error instanceof SolGuardApiError && error.code === "invalid_timeout",
  );
});

test("client uses NEXT_PUBLIC_GATEWAY_URL when baseUrl is omitted", () => {
  const previous = process.env.NEXT_PUBLIC_GATEWAY_URL;
  process.env.NEXT_PUBLIC_GATEWAY_URL = "http://env-gateway.test:8081";
  try {
    const client = new SolGuardClient({ fetch: async () => jsonResponse({}) });
    assert.equal(client.baseUrl, "http://env-gateway.test:8081");
  } finally {
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_GATEWAY_URL;
    } else {
      process.env.NEXT_PUBLIC_GATEWAY_URL = previous;
    }
  }
});

test("client falls back to the local default gateway URL", () => {
  const previous = process.env.NEXT_PUBLIC_GATEWAY_URL;
  delete process.env.NEXT_PUBLIC_GATEWAY_URL;
  try {
    const client = new SolGuardClient({ fetch: async () => jsonResponse({}) });
    assert.equal(client.baseUrl, DEFAULT_GATEWAY_URL);
  } finally {
    if (previous !== undefined) {
      process.env.NEXT_PUBLIC_GATEWAY_URL = previous;
    }
  }
});


test("billingStatus() encodes account_id, sends GET with X-API-Key, and returns BillingStatus", async () => {
  const accountId = "acct /?&=+";
  const expectedPath =
    "/v1/billing/status?account_id=acct%20%2F%3F%26%3D%2B";
  const payload = {
    account_id: accountId,
    plan: "pro",
    status: "active",
  };
  let capturedUrl;
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080/",
    apiKey: "  billing-api-key  ",
    fetch: async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return jsonResponse(payload);
    },
  });

  const result = await client.billingStatus(accountId);

  assert.equal(capturedUrl, `http://gateway.test:8080${expectedPath}`);
  assert.equal(capturedInit.method, "GET");
  assert.equal(capturedInit.body, undefined);
  assert.equal(capturedInit.headers.Accept, "application/json");
  assert.equal(capturedInit.headers["X-API-Key"], "billing-api-key");
  assert.equal(capturedInit.headers["Content-Type"], undefined);
  assert.ok(capturedInit.signal instanceof AbortSignal);
  assert.deepEqual(result, payload);
});

test("billingStatus() omits X-API-Key when apiKey is unset", async () => {
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    fetch: async (_url, init) => {
      capturedInit = init;
      return jsonResponse({
        account_id: "acct_free",
        plan: "free",
        status: "cancelled",
      });
    },
  });

  const result = await client.billingStatus("acct_free");

  assert.equal(capturedInit.method, "GET");
  assert.equal(Object.hasOwn(capturedInit.headers, "X-API-Key"), false);
  assert.deepEqual(result, {
    account_id: "acct_free",
    plan: "free",
    status: "cancelled",
  });
});

test("billingStatus() validates BillingStatus responses", async () => {
  const validStatuses = [
    { account_id: "acct_free", plan: "free", status: "active" },
    { account_id: "acct_cancelled", plan: "pro", status: "cancelled" },
  ];
  for (const payload of validStatuses) {
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      fetch: async () => jsonResponse(payload),
    });
    assert.deepEqual(await client.billingStatus(payload.account_id), payload);
  }

  const invalidPayloads = [
    null,
    [],
    { plan: "pro", status: "active" },
    { account_id: 42, plan: "pro", status: "active" },
    { account_id: "acct_bad_plan", plan: "enterprise", status: "active" },
    { account_id: "acct_bad_status", plan: "pro", status: "past_due" },
  ];
  for (const payload of invalidPayloads) {
    const client = new SolGuardClient({
      baseUrl: "http://gateway.test:8080",
      fetch: async () => jsonResponse(payload),
    });
    await assert.rejects(
      () => client.billingStatus("acct_test"),
      (error) => {
        assert.ok(error instanceof SolGuardApiError);
        assert.equal(error.status, 200);
        assert.equal(error.code, "invalid_response");
        assert.equal(
          error.message,
          "Gateway returned an invalid BillingStatus.",
        );
        return true;
      },
    );
  }
});

test("billingStatus() maps 401 unauthorized responses without leaking the key", async () => {
  const secret = "super-secret-billing-api-key";
  let capturedInit;
  const client = new SolGuardClient({
    baseUrl: "http://gateway.test:8080",
    apiKey: secret,
    fetch: async (_url, init) => {
      capturedInit = init;
      return jsonResponse(
        {
          error: {
            code: "unauthorized",
            message: "Missing or invalid API key.",
          },
        },
        401,
      );
    },
  });

  await assert.rejects(
    () => client.billingStatus("acct_protected"),
    (error) => {
      assert.ok(error instanceof SolGuardApiError);
      assert.equal(error.status, 401);
      assert.equal(error.code, "unauthorized");
      assert.equal(error.message, "Missing or invalid API key.");
      assert.equal(error.message.includes(secret), false);
      return true;
    },
  );
  assert.equal(capturedInit.headers["X-API-Key"], secret);
});
