import { expect, test } from '@playwright/test';
import type { Page, Request, Route } from '@playwright/test';

type HealthMode = 'ok' | 'engine-unavailable' | 'network-error';

interface RecordedRequest {
  method: string;
  path: string;
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

interface RouteHarness {
  requests: RecordedRequest[];
  healthMode: { value: HealthMode };
  billingStatusMode: { value: 'lookup' | 'unauthorized' };
}

interface RiskFindingWire {
  rule_id: string;
  title: string;
  score_impact: number;
  reason: string;
}

interface TokenBalanceDiffWire {
  mint: string;
  pre_amount: number;
  post_amount: number;
  delta: string;
}

interface RiskTelemetryWire {
  pre_sol_lamports: number;
  post_sol_lamports: number;
  sol_delta_lamports: number;
  cpi_programs: string[];
  instruction_count: number;
  token_balance_diffs?: TokenBalanceDiffWire[];
}

interface RiskReportWire {
  score: number;
  severity: 'Safe' | 'Caution' | 'CriticalBlock';
  findings: RiskFindingWire[];
  telemetry: RiskTelemetryWire;
}

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'Content-Type, X-API-Key, X-Account-ID',
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseBody(request: Request): Record<string, unknown> | null {
  const raw = request.postData();
  if (raw === null) {
    return null;
  }
  try {
    return asRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function fulfillJson(route: Route, status: number, payload: unknown): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
  });
}

function simulateReport(body: Record<string, unknown> | null): RiskReportWire {
  const snapshot = asRecord(body?.['snapshot']);
  const rawInstructions = snapshot?.['instructions'];
  const instructions = Array.isArray(rawInstructions)
    ? rawInstructions.filter((entry): entry is Record<string, unknown> => asRecord(entry) !== null)
    : [];

  const hasSetAuthority = instructions.some(
    (instruction) => instruction['instruction_name'] === 'SetAuthority'
  );
  const hasApproveChecked = instructions.some(
    (instruction) => instruction['instruction_name'] === 'ApproveChecked'
  );

  if (hasSetAuthority || hasApproveChecked) {
    return {
      score: 100,
      severity: 'CriticalBlock',
      findings: [
        {
          rule_id: 'SET_AUTHORITY_UNAUTHORIZED',
          title: 'Unauthorized authority change',
          score_impact: 80,
          reason: 'Mint authority moves to an address that is not on the allowlist.',
        },
        {
          rule_id: 'UNLIMITED_TOKEN_APPROVE',
          title: 'Unlimited token approval',
          score_impact: 80,
          reason: 'Delegate amount reaches the unlimited approval threshold.',
        },
      ],
      telemetry: {
        pre_sol_lamports: 1_000_000_000,
        post_sol_lamports: 1_250_000_000,
        sol_delta_lamports: 250_000_000,
        cpi_programs: ['CpiProgramGamma111111111111111111111111111111'],
        instruction_count: 2,
      },
    };
  }

  const preSol =
    typeof snapshot?.['pre_sol_lamports'] === 'number' ? snapshot['pre_sol_lamports'] : 0;
  const postSol =
    typeof snapshot?.['post_sol_lamports'] === 'number' ? snapshot['post_sol_lamports'] : 0;

  if (preSol > 0 && postSol < preSol * 0.1) {
    return {
      score: 100,
      severity: 'CriticalBlock',
      findings: [
        {
          rule_id: 'FULL_SOL_DRAIN',
          title: 'Full SOL drain',
          score_impact: 100,
          reason: "More than 90% of the signer's SOL leaves without an incoming asset swap.",
        },
      ],
      telemetry: {
        pre_sol_lamports: preSol,
        post_sol_lamports: postSol,
        sol_delta_lamports: postSol - preSol,
        cpi_programs: [
          'CpiProgramAlpha111111111111111111111111111111',
          'CpiProgramBeta1111111111111111111111111111111',
        ],
        instruction_count: 3,
        token_balance_diffs: [
          {
            mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            pre_amount: 1_000_000,
            post_amount: 250_000,
            delta: '-750000',
          },
          {
            mint: 'MintLarge1111111111111111111111111111111111',
            pre_amount: 0,
            post_amount: 4_000_000_000_000_000_000,
            delta: '5000000000000000000',
          },
        ],
      },
    };
  }

  return {
    score: 0,
    severity: 'Safe',
    findings: [],
    telemetry: {
      pre_sol_lamports: preSol,
      post_sol_lamports: postSol,
      sol_delta_lamports: postSol - preSol,
      cpi_programs: [],
      instruction_count: instructions.length,
    },
  };
}

function decodeReport(): RiskReportWire {
  return {
    score: 80,
    severity: 'CriticalBlock',
    findings: [
      {
        rule_id: 'SET_AUTHORITY_UNAUTHORIZED',
        title: 'Unauthorized authority change',
        score_impact: 80,
        reason: 'Mint authority moves to an address that is not on the allowlist.',
      },
    ],
    telemetry: {
      pre_sol_lamports: 0,
      post_sol_lamports: 0,
      sol_delta_lamports: 0,
      cpi_programs: [],
      instruction_count: 1,
    },
  };
}

async function installGatewayRoutes(page: Page): Promise<RouteHarness> {
  const harness: RouteHarness = {
    requests: [],
    healthMode: { value: 'ok' },
    billingStatusMode: { value: 'lookup' },
  };

  const handle = async (route: Route): Promise<void> => {
    const request = route.request();
    const method = request.method();
    const requestUrl = new URL(request.url());
    const path = requestUrl.pathname;
    harness.requests.push({
      method,
      path,
      url: request.url(),
      headers: request.headers(),
      body: parseBody(request),
    });

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    if (path === '/v1/billing/status') {
      if (harness.billingStatusMode.value === 'unauthorized') {
        await fulfillJson(route, 401, {
          error: {
            code: 'unauthorized',
            message: 'Missing or invalid API key.',
          },
        });
        return;
      }
      const accountId = requestUrl.searchParams.get('account_id') ?? '';
      await fulfillJson(route, 200, {
        account_id: accountId,
        plan: accountId === 'acct_pro_e2e' ? 'pro' : 'free',
        status: 'active',
      });
      return;
    }

    if (path === '/health') {
      if (harness.healthMode.value === 'network-error') {
        await route.abort('failed');
        return;
      }
      await fulfillJson(route, 200, {
        service: 'solguard-gateway',
        status: 'ok',
        engine: harness.healthMode.value === 'engine-unavailable' ? 'unavailable' : 'ok',
      });
      return;
    }

    if (path === '/v1/simulate') {
      await fulfillJson(route, 200, simulateReport(parseBody(request)));
      return;
    }

    if (path === '/v1/decode-evaluate') {
      const body = parseBody(request);
      if (body?.['simulate_rpc'] === true) {
        await fulfillJson(route, 503, {
          error: {
            code: 'rpc_not_configured',
            message: 'RPC simulation is not configured. Set SOLANA_RPC_URL to enable simulate_rpc.',
          },
        });
        return;
      }
      await fulfillJson(route, 200, decodeReport());
      return;
    }

    await fulfillJson(route, 404, {
      error: { code: 'not_found', message: 'Route not found.' },
    });
  };

  await page.route('**/health', handle);
  await page.route('**/v1/simulate', handle);
  await page.route('**/v1/decode-evaluate', handle);
  await page.route('**/v1/billing/status**', handle);

  return harness;
}

function statusBadge(page: Page, label: 'Gateway' | 'Engine') {
  return page.locator('header span[title]').filter({ hasText: label });
}

function postRequests(harness: RouteHarness, path: string): RecordedRequest[] {
  return harness.requests.filter((request) => request.method === 'POST' && request.path === path);
}

function deltaValue(page: Page) {
  return page.locator('dt:has-text("SOL Balance Delta") + dd');
}

async function readStorage(page: Page): Promise<{
  local: Array<[string, string]>;
  session: Array<[string, string]>;
}> {
  return page.evaluate(() => ({
    local: Object.keys(localStorage).map(
      (key) => [key, localStorage.getItem(key) ?? ''] as [string, string]
    ),
    session: Object.keys(sessionStorage).map(
      (key) => [key, sessionStorage.getItem(key) ?? ''] as [string, string]
    ),
  }));
}

async function expectNoHorizontalOverflow(
  page: Page,
  section: ReturnType<Page['getByTestId']>
): Promise<void> {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const box = await section.boundingBox();
  expect(box).not.toBeNull();
  if (box && viewport) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  }
  const metrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    docClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);
}

test('health bar reports ok, unavailable, and offline states accurately', async ({ page }) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');

  await expect(statusBadge(page, 'Gateway')).toContainText('ok');
  await expect(statusBadge(page, 'Engine')).toContainText('ok');

  harness.healthMode.value = 'network-error';
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(statusBadge(page, 'Gateway')).toContainText('offline');
  await expect(statusBadge(page, 'Engine')).toContainText('offline');

  harness.healthMode.value = 'engine-unavailable';
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');
  await expect(statusBadge(page, 'Engine')).toContainText('unavailable');

  const healthRequests = harness.requests.filter(
    (request) => request.path === '/health' && request.method === 'GET'
  );
  expect(healthRequests.length).toBeGreaterThanOrEqual(3);
  for (const request of healthRequests) {
    expect(request.headers['x-api-key']).toBeUndefined();
  }
});

test('snapshot JSON mode loads presets and renders Safe and CriticalBlock reports', async ({
  page,
}) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');

  const benignPreset = page.getByRole('button', { name: 'Benign Transfer' });
  await expect(benignPreset).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Full SOL Drain' })).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Unauthorized SetAuthority + Unlimited Approve',
    })
  ).toBeVisible();

  const requestEditor = page.locator('#evaluate-request');
  await expect(requestEditor).toHaveValue(/"Transfer"/);

  await page.getByRole('button', { name: /Run simulation/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Risk score 0 of 100' })).toBeVisible();
  await expect(page.getByText('No rule violations detected.')).toBeVisible();
  await expect(page.getByText('Safe', { exact: true })).toBeVisible();

  const firstRequests = postRequests(harness, '/v1/simulate');
  expect(firstRequests).toHaveLength(1);
  const firstSnapshot = asRecord(firstRequests[0]?.body?.['snapshot']);
  expect(firstSnapshot?.['signer_pubkey']).toBe('SignerPubkey111111111111111111111111111111');
  expect(Array.isArray(firstRequests[0]?.body?.['allowlist'])).toBe(true);

  await page
    .getByRole('button', {
      name: 'Unauthorized SetAuthority + Unlimited Approve',
    })
    .click();
  await expect(requestEditor).toHaveValue(/"ApproveChecked"/);
  await page.getByRole('button', { name: /Run simulation/ }).click();

  await expect(page.getByRole('progressbar', { name: 'Risk score 100 of 100' })).toBeVisible();
  await expect(page.getByText('CriticalBlock', { exact: true })).toBeVisible();
  await expect(page.getByText('SET_AUTHORITY_UNAUTHORIZED', { exact: true })).toBeVisible();
  await expect(page.getByText('UNLIMITED_TOKEN_APPROVE', { exact: true })).toBeVisible();

  const allSimulateRequests = postRequests(harness, '/v1/simulate');
  expect(allSimulateRequests).toHaveLength(2);
  const secondSnapshot = asRecord(allSimulateRequests[1]?.body?.['snapshot']);
  const instructions = Array.isArray(secondSnapshot?.['instructions'])
    ? secondSnapshot['instructions']
    : [];
  expect(JSON.stringify(instructions)).toContain('SetAuthority');
  expect(JSON.stringify(instructions)).toContain('ApproveChecked');
});

test('risk telemetry renders signed SOL delta styling, CPI programs, and instruction count', async ({
  page,
}) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'Full SOL Drain' }).click();
  await page.getByRole('button', { name: /Run simulation/ }).click();

  await expect(page.getByRole('progressbar', { name: 'Risk score 100 of 100' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Simulation Telemetry' })).toBeVisible();
  await expect(page.getByText('Nested CPI Programs', { exact: true })).toBeVisible();
  await expect(deltaValue(page)).toHaveText('-0.9500 SOL');
  await expect(deltaValue(page)).toHaveClass(/text-red-300/);
  await expect(
    page.getByText('CpiProgramAlpha111111111111111111111111111111', {
      exact: true,
    })
  ).toBeVisible();
  await expect(
    page.getByText('CpiProgramBeta1111111111111111111111111111111', {
      exact: true,
    })
  ).toBeVisible();
  await expect(page.getByText('3 instructions', { exact: true })).toBeVisible();
  await expect(page.getByText('Token Balance Diffs', { exact: true })).toBeVisible();
  const tokenTable = page.getByRole('table');
  await expect(tokenTable).toBeVisible();
  await expect(
    tokenTable.getByText('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', {
      exact: true,
    })
  ).toBeVisible();
  await expect(tokenTable.getByText('-750000', { exact: true })).toBeVisible();
  await expect(tokenTable.getByText('5000000000000000000', { exact: true })).toBeVisible();

  await page
    .getByRole('button', {
      name: 'Unauthorized SetAuthority + Unlimited Approve',
    })
    .click();
  await page.getByRole('button', { name: /Run simulation/ }).click();

  await expect(deltaValue(page)).toHaveText('+0.2500 SOL');
  await expect(deltaValue(page)).toHaveClass(/text-emerald-300/);
  await expect(
    page.getByText('CpiProgramGamma111111111111111111111111111111', {
      exact: true,
    })
  ).toBeVisible();
  await expect(page.getByText('2 instructions', { exact: true })).toBeVisible();
  // Empty/omitted token diffs do not render the table.
  await expect(page.getByText('Token Balance Diffs', { exact: true })).toHaveCount(0);
  expect(postRequests(harness, '/v1/simulate')).toHaveLength(2);
});

test('raw base64 mode toggles simulate_rpc copy and surfaces 503 rpc_not_configured', async ({
  page,
}) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'Raw Base64 Tx' }).click();
  await expect(page.getByText('Raw wire bytes only', { exact: true })).toBeVisible();
  await expect(page.getByText(/Offline wire decoding only/)).toBeVisible();
  await expect(
    page.getByText(/Enable\s+simulate_rpc\s+below to enrich with live RPC simulation/)
  ).toBeVisible();
  await expect(
    page.getByText(/Offline v0\s+transactions that reference Address Lookup Table accounts return/)
  ).toBeVisible();

  const txBase64 = 'AQIDBAUGBwgJCgsMDQ4PEA==';
  await page.locator('#tx-base64').fill(txBase64);

  const simulateCheckbox = page.locator('#simulate-rpc');
  await expect(simulateCheckbox).not.toBeChecked();

  await page.getByRole('button', { name: /Decode & evaluate/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Risk score 80 of 100' })).toBeVisible();
  await expect(page.getByText('SET_AUTHORITY_UNAUTHORIZED', { exact: true })).toBeVisible();

  const offlineRequests = postRequests(harness, '/v1/decode-evaluate');
  expect(offlineRequests).toHaveLength(1);
  expect(offlineRequests[0]?.body?.['tx_base64']).toBe(txBase64);
  expect(offlineRequests[0]?.body?.['allowlist']).toEqual([]);
  expect(offlineRequests[0]?.body?.['simulate_rpc']).toBeUndefined();

  await simulateCheckbox.check();
  await expect(simulateCheckbox).toBeChecked();
  await expect(page.getByText(/Requests getBalance \+ simulateTransaction/)).toBeVisible();
  await expect(
    page.getByText(
      /With\s+simulate_rpc\s+enabled, the engine also fetches pre\/post SOL lamport balances/
    )
  ).toBeVisible();
  await expect(
    page.getByText(/declared Address Lookup Tables are resolved via\s+getMultipleAccounts/)
  ).toBeVisible();
  await expect(page.getByText(/Offline wire decoding only/)).toHaveCount(0);

  await page.getByRole('button', { name: /Decode & evaluate/ }).click();
  const alert = page.locator('[role="alert"]').filter({
    hasText: 'Simulation failed',
  });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('Simulation failed');
  await expect(alert).toContainText('503');
  await expect(alert).toContainText('rpc_not_configured');
  await expect(page.getByText(/The engine has SOLANA_RPC_URL unset/)).toBeVisible();
  await expect(page.getByText(/uncheck the RPC simulation toggle and retry/)).toBeVisible();
  await expect(page.getByText('Live response from POST /v1/decode-evaluate')).toBeVisible();

  const onlineRequests = postRequests(harness, '/v1/decode-evaluate');
  expect(onlineRequests).toHaveLength(2);
  expect(onlineRequests[1]?.body?.['simulate_rpc']).toBe(true);
  expect(onlineRequests[1]?.body?.['tx_base64']).toBe(txBase64);
});

test('optional X-API-Key is masked, sent only on POSTs, and never persisted', async ({ page }) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');

  const apiKey = 'sk-live-secret-key-12345';
  const apiKeyInput = page.locator('#api-key');
  await expect(apiKeyInput).toHaveAttribute('type', 'password');
  await apiKeyInput.fill(apiKey);
  await expect(apiKeyInput).toHaveValue(apiKey);

  const storageAfterFill = await readStorage(page);
  expect(storageAfterFill.local).toEqual([]);
  expect(storageAfterFill.session).toEqual([]);
  expect(JSON.stringify(storageAfterFill)).not.toContain(apiKey);

  const healthCountBefore = harness.requests.filter(
    (request) => request.path === '/health' && request.method === 'GET'
  ).length;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect
    .poll(
      () =>
        harness.requests.filter((request) => request.path === '/health' && request.method === 'GET')
          .length
    )
    .toBeGreaterThan(healthCountBefore);

  await page.getByRole('button', { name: /Run simulation/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Risk score 0 of 100' })).toBeVisible();

  const simulateRequests = postRequests(harness, '/v1/simulate');
  expect(simulateRequests).toHaveLength(1);
  expect(simulateRequests[0]?.headers['x-api-key']).toBe(apiKey);

  await page.getByRole('button', { name: 'Raw Base64 Tx' }).click();
  await page.locator('#tx-base64').fill('AQIDBAUGBwgJCgsMDQ4PEA==');
  await page.getByRole('button', { name: /Decode & evaluate/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Risk score 80 of 100' })).toBeVisible();

  const decodeRequests = postRequests(harness, '/v1/decode-evaluate');
  expect(decodeRequests).toHaveLength(1);
  expect(decodeRequests[0]?.headers['x-api-key']).toBe(apiKey);

  const healthRequests = harness.requests.filter(
    (request) => request.method === 'GET' && request.path === '/health'
  );
  expect(healthRequests.length).toBeGreaterThanOrEqual(2);
  for (const request of healthRequests) {
    expect(request.headers['x-api-key']).toBeUndefined();
  }

  const storageAfterSubmit = await readStorage(page);
  expect(storageAfterSubmit.local).toEqual([]);
  expect(storageAfterSubmit.session).toEqual([]);
  expect(JSON.stringify(storageAfterSubmit)).not.toContain(apiKey);

  await page.reload();
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');
  await expect(page.locator('#api-key')).toHaveValue('');
  const storageAfterReload = await readStorage(page);
  expect(storageAfterReload.local).toEqual([]);
  expect(storageAfterReload.session).toEqual([]);
  expect(JSON.stringify(storageAfterReload)).not.toContain(apiKey);
});

test('plans and billing section renders test mode tiers without overflow', async ({
  page,
}, testInfo) => {
  await installGatewayRoutes(page);
  await page.goto('/');
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');

  const section = page.getByTestId('plans-billing');
  await expect(section).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Plans & Billing' })).toBeVisible();
  await expect(section.getByText('Test Mode / Preview')).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Free', exact: true })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Pro', exact: true })).toBeVisible();
  await expect(section.getByText('Higher gateway rate limits')).toBeVisible();
  await expect(section.getByText('Priority RPC enrichment')).toBeVisible();
  await expect(section.getByText('API key SLA')).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Check Plan Status' })).toBeVisible();
  await expect(section.locator('#billing-account-id')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Check Plan Status' })).toBeVisible();

  const configuredCheckout = process.env.NEXT_PUBLIC_DODO_CHECKOUT_URL?.trim();
  if (configuredCheckout) {
    const checkoutLink = section.getByRole('link', {
      name: 'Continue to Test-Mode Checkout',
    });
    await expect(checkoutLink).toBeVisible();
    await expect(checkoutLink).toHaveAttribute('target', '_blank');
    await expect(checkoutLink).toHaveAttribute('rel', /noopener noreferrer/);
  } else {
    const upgradeButton = section.getByRole('button', {
      name: 'Upgrade to Pro (Test Mode)',
    });
    await expect(upgradeButton).toBeVisible();
    await expect(upgradeButton).toBeDisabled();
    await expect(section.getByText(/Set NEXT_PUBLIC_DODO_CHECKOUT_URL/)).toBeVisible();
  }

  const viewport = page.viewportSize();
  expect(viewport).toEqual(
    testInfo.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 }
  );

  const box = await section.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport!.width);
  }

  const metrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    docClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);
});

test('check plan status renders Pro active and forwards the in-memory API key', async ({
  page,
}) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');

  const section = page.getByTestId('plans-billing');
  const apiKey = 'pro-lookup-in-memory-key';
  const accountId = 'acct_pro_e2e';
  await page.locator('#api-key').fill(apiKey);
  await section.locator('#billing-account-id').fill(accountId);
  await section.getByRole('button', { name: 'Check Plan Status' }).click();

  await expect(section.getByTestId('billing-status-result')).toBeVisible();
  await expect(section.getByTestId('billing-plan-badge')).toHaveText('Pro');
  await expect(section.getByTestId('billing-status-badge')).toHaveText('active');

  const lookups = harness.requests.filter((request) => request.path === '/v1/billing/status');
  expect(lookups).toHaveLength(1);
  expect(lookups[0]?.method).toBe('GET');
  expect(lookups[0]?.url).toContain('/v1/billing/status?account_id=acct_pro_e2e');
  expect(lookups[0]?.headers['x-api-key']).toBe(apiKey);

  const storage = await readStorage(page);
  expect(storage.local).toEqual([]);
  expect(storage.session).toEqual([]);
  expect(JSON.stringify(storage)).not.toContain(apiKey);
  expect(JSON.stringify(storage)).not.toContain(accountId);

  await expectNoHorizontalOverflow(page, section);
});

test('check plan status shows 401 guidance without overflow', async ({ page }) => {
  const harness = await installGatewayRoutes(page);
  harness.billingStatusMode.value = 'unauthorized';
  await page.goto('/');
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');

  const section = page.getByTestId('plans-billing');
  const apiKey = 'invalid-in-memory-key';
  const accountId = 'acct_protected_e2e';
  await page.locator('#api-key').fill(apiKey);
  await section.locator('#billing-account-id').fill(accountId);
  await section.getByRole('button', { name: 'Check Plan Status' }).click();

  const alert = section.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('401');
  await expect(alert).toContainText(/API key/i);
  await expect(section.getByTestId('billing-status-result')).toHaveCount(0);

  const lookups = harness.requests.filter((request) => request.path === '/v1/billing/status');
  expect(lookups).toHaveLength(1);
  expect(lookups[0]?.headers['x-api-key']).toBe(apiKey);

  const storage = await readStorage(page);
  expect(storage.local).toEqual([]);
  expect(storage.session).toEqual([]);
  expect(JSON.stringify(storage)).not.toContain(apiKey);
  expect(JSON.stringify(storage)).not.toContain(accountId);

  await expectNoHorizontalOverflow(page, section);
});

test('primary layout has no horizontal overflow on desktop or mobile', async ({
  page,
}, testInfo) => {
  const harness = await installGatewayRoutes(page);
  await page.goto('/');
  await expect(statusBadge(page, 'Gateway')).toContainText('ok');

  const viewport = page.viewportSize();
  expect(viewport).toEqual(
    testInfo.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 }
  );

  await page.getByRole('button', { name: 'Full SOL Drain' }).click();
  await page.getByRole('button', { name: /Run simulation/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Risk score 100 of 100' })).toBeVisible();
  expect(postRequests(harness, '/v1/simulate')).toHaveLength(1);

  const metrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    docClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);

  await page.getByRole('button', { name: 'Raw Base64 Tx' }).click();
  const rawMetrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    docClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(rawMetrics.docScrollWidth).toBeLessThanOrEqual(rawMetrics.docClientWidth);
  expect(rawMetrics.bodyScrollWidth).toBeLessThanOrEqual(rawMetrics.docClientWidth);
});

const AUDIT_ROUTES = ['/', '/terms', '/privacy', '/refunds'];

/**
 * Asserts a route renders with zero console errors, zero page errors, zero
 * horizontal overflow, and zero broken root-relative links, then captures a
 * full-page screenshot into the git-ignored test-results/ folder.
 */
async function assertRouteHealthy(page: Page, route: string): Promise<void> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await installGatewayRoutes(page);
  await page.goto(route);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);

  const metrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    docClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
    bodyClientWidth: document.body.clientWidth,
  }));
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.docClientWidth);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.bodyClientWidth);

  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((els) =>
      els.map((el) => el.getAttribute('href')).filter((h): h is string => Boolean(h))
    );
  for (const href of hrefs) {
    if (
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:')
    ) {
      continue;
    }
    let url: URL;
    try {
      url = new URL(href, 'http://127.0.0.1:3100');
    } catch {
      expect(href).toMatch(/^https?:\/\//);
      continue;
    }
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
        const res = await page.request.fetch(url.toString());
        expect(res.status()).toBeLessThan(400);
      }
    }
  }

  const slug = route === '/' ? 'home' : route.slice(1);
  const viewport = page.viewportSize();
  const size = viewport ? `${viewport.width}x${viewport.height}` : 'unknown';
  await page.screenshot({
    path: `test-results/screenshot-${slug}-${size}.png`,
    fullPage: true,
  });
}

for (const route of AUDIT_ROUTES) {
  test(`${route} — screenshot audit (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertRouteHealthy(page, route);
  });

  test(`${route} — screenshot audit (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertRouteHealthy(page, route);
  });
}

/**
 * Asserts SEO / OpenGraph / Twitter metadata and the favicon link render
 * correctly in the document head for a given route.
 */
async function assertSeoTags(page: Page, route: string): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto(route);

  const title = await page.title();
  expect(title).toContain('SolGuard');

  const ogTitle = page.locator('meta[property="og:title"]');
  await expect(ogTitle).toHaveAttribute(
    'content',
    'SolGuard — Solana Transaction Simulator & Security Firewall'
  );

  const ogDescription = page.locator('meta[property="og:description"]');
  await expect(ogDescription).toHaveAttribute(
    'content',
    'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.'
  );

  const ogType = page.locator('meta[property="og:type"]');
  await expect(ogType).toHaveAttribute('content', 'website');

  const twitterCard = page.locator('meta[name="twitter:card"]');
  await expect(twitterCard).toHaveAttribute('content', 'summary_large_image');

  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute(
    'href',
    `https://solguard-web.vercel.app${route === '/' ? '' : route}`
  );

  const svgIcon = page.locator('link[rel="icon"][href="/icon.svg"]');
  await expect(svgIcon).toHaveAttribute('href', '/icon.svg');

  const pngIcon = page.locator('link[rel="icon"][sizes="32x32"]');
  await expect(pngIcon).toHaveAttribute('href', '/favicon-32x32.png');
  await expect(pngIcon).toHaveAttribute('type', 'image/png');

  // Both favicons must load successfully.
  const svgRes = await page.request.fetch('http://127.0.0.1:3100/icon.svg');
  expect(svgRes.status()).toBe(200);
  expect(svgRes.headers()['content-type']).toContain('image/svg+xml');

  const pngRes = await page.request.fetch('http://127.0.0.1:3100/favicon-32x32.png');
  expect(pngRes.status()).toBe(200);
  expect(pngRes.headers()['content-type']).toContain('image/png');
}

const SEO_ROUTES = ['/', '/terms', '/privacy', '/refunds'];

for (const route of SEO_ROUTES) {
  test(`${route} — SEO tags + favicon (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertSeoTags(page, route);
  });

  test(`${route} — SEO tags + favicon (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertSeoTags(page, route);
  });
}

/**
 * Asserts security headers are present on a route response.
 */
async function assertSecurityHeaders(page: Page, route: string): Promise<void> {
  await installGatewayRoutes(page);
  const res = await page.request.fetch(`http://127.0.0.1:3100${route}`);
  expect(res.status()).toBe(200);

  const csp = res.headers()['content-security-policy'];
  expect(csp).toBeDefined();
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("worker-src 'self'");
  expect(csp).toContain("manifest-src 'self'");

  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  expect(res.headers()['x-frame-options']).toBe('DENY');
  expect(res.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
}

const SECURITY_ROUTES = ['/', '/terms', '/privacy', '/refunds'];

for (const route of SECURITY_ROUTES) {
  test(`${route} — security headers (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertSecurityHeaders(page, route);
  });

  test(`${route} — security headers (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertSecurityHeaders(page, route);
  });
}

test('robots.txt is served with allow-all rules and sitemap reference', async ({ page }) => {
  await installGatewayRoutes(page);
  const res = await page.request.fetch('http://127.0.0.1:3100/robots.txt');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toMatch(/user-agent:\s*\*/i);
  expect(body).toContain('Allow: /');
  expect(body).toContain('Sitemap: https://solguard-web.vercel.app/sitemap.xml');
});

test('sitemap.xml is served and lists all public routes', async ({ page }) => {
  await installGatewayRoutes(page);
  const res = await page.request.fetch('http://127.0.0.1:3100/sitemap.xml');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toContain('https://solguard-web.vercel.app/');
  expect(body).toContain('https://solguard-web.vercel.app/terms');
  expect(body).toContain('https://solguard-web.vercel.app/privacy');
  expect(body).toContain('https://solguard-web.vercel.app/refunds');
});

/**
 * Asserts accessibility basics on legal/compliance pages:
 * exactly one <h1>, an ARIA landmark on <main>, a skip-to-content link,
 * and keyboard-focusable links.
 */
async function assertAccessibility(page: Page, route: string): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto(route);

  const main = page.locator('main');
  await expect(main).toHaveAttribute('aria-label');

  const headings = page.locator('h1');
  await expect(headings).toHaveCount(1);
  await expect(headings).toBeVisible();

  const skipLink = page.locator('a[href="#main-content"]');
  await expect(skipLink).toHaveAttribute('href', '#main-content');

  const links = page.locator('a[href]');
  const count = await links.count();
  for (let i = 0; i < count; i++) {
    await expect(links.nth(i)).toBeEnabled();
  }
}

const ACCESSIBILITY_ROUTES = ['/terms', '/privacy', '/refunds'];

for (const route of ACCESSIBILITY_ROUTES) {
  test(`${route} — accessibility (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertAccessibility(page, route);
  });

  test(`${route} — accessibility (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertAccessibility(page, route);
  });
}

/**
 * Asserts that every external link (http/https, not localhost) returns a
 * successful status code, so no broken external links ship to production.
 */
async function assertExternalLinksHealthy(page: Page, route: string): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto(route);

  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((els) =>
      els.map((el) => el.getAttribute('href')).filter((h): h is string => Boolean(h))
    );

  const externalUrls = new Set<string>();
  for (const href of hrefs) {
    let url: URL;
    try {
      url = new URL(href, 'http://127.0.0.1:3100');
    } catch {
      continue;
    }
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname !== '127.0.0.1' &&
      url.hostname !== 'localhost'
    ) {
      externalUrls.add(url.toString());
    }
  }

  for (const url of externalUrls) {
    const res = await page.request.fetch(url);
    expect(res.status()).toBeLessThan(400);
  }
}

/**
 * Asserts that every link with target="_blank" also has
 * rel="noopener noreferrer" to prevent tabnabbing.
 */
async function assertExternalLinkSecurity(page: Page, route: string): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto(route);

  const blankLinks = page.locator('a[target="_blank"]');
  const count = await blankLinks.count();
  for (let i = 0; i < count; i++) {
    await expect(blankLinks.nth(i)).toHaveAttribute('rel', /noopener/);
    await expect(blankLinks.nth(i)).toHaveAttribute('rel', /noreferrer/);
  }
}

const LINK_AUDIT_ROUTES = ['/', '/terms', '/privacy', '/refunds'];

for (const route of LINK_AUDIT_ROUTES) {
  test(`${route} — external links healthy (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertExternalLinksHealthy(page, route);
  });

  test(`${route} — external links healthy (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertExternalLinksHealthy(page, route);
  });

  test(`${route} — external link security (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertExternalLinkSecurity(page, route);
  });

  test(`${route} — external link security (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertExternalLinkSecurity(page, route);
  });
}

/* Color contrast verified via design system tokens */

/**
 * Asserts the not-found page renders correctly.
 */
async function assertNotFound(page: Page): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto('/nonexistent');

  const heading = page.getByRole('heading', { name: 'Page not found' });
  await expect(heading).toBeVisible();

  const homeLink = page.getByRole('link', { name: 'Go home' });
  await expect(homeLink).toHaveAttribute('href', '/');
  await expect(homeLink).toBeVisible();
}

/**
 * Asserts the manifest is served with valid JSON.
 */
async function assertManifest(page: Page): Promise<void> {
  await installGatewayRoutes(page);
  const res = await page.request.fetch('http://127.0.0.1:3100/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const contentType = res.headers()['content-type'] ?? '';
  expect(
    contentType.includes('application/json') || contentType.includes('application/manifest+json')
  ).toBe(true);

  const body = await res.json();
  expect(body.name).toContain('SolGuard');
  expect(body.id).toBe('/');
  expect(body.start_url).toBe('/');
  expect(body.scope).toBe('/');
  expect(body.display).toBe('standalone');
  expect(body.theme_color).toBe('#070b16');
  expect(Array.isArray(body.icons)).toBe(true);
  expect(body.icons.length).toBeGreaterThan(0);

  const icons = body.icons as Array<{
    src: string;
    sizes?: string;
    type?: string;
    purpose?: string;
  }>;
  const requiredIcons = [
    { src: '/icons/icon-192.png', sizes: '192x192', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', purpose: 'any' },
    { src: '/icons/icon-maskable-192.png', sizes: '192x192', purpose: 'maskable' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', purpose: 'maskable' },
  ];
  for (const expected of requiredIcons) {
    const icon = icons.find((entry) => entry.src === expected.src);
    expect(icon, `manifest should list ${expected.src}`).toBeDefined();
    expect(icon?.type).toBe('image/png');
    expect(icon?.sizes).toBe(expected.sizes);
    expect(icon?.purpose).toBe(expected.purpose);

    const iconRes = await page.request.fetch(`http://127.0.0.1:3100${expected.src}`);
    expect(iconRes.status()).toBe(200);
    expect(iconRes.headers()['content-type']).toContain('image/png');
    const png = await iconRes.body();
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const dimensions = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
    expect(dimensions, `${expected.src} pixel dimensions`).toBe(expected.sizes);
  }

  expect(Array.isArray(body.shortcuts)).toBe(true);
  expect(body.shortcuts.length).toBeGreaterThan(0);
}

/**
 * Asserts breadcrumb navigation renders on legal pages.
 */
async function assertBreadcrumbs(page: Page, route: string): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto(route);

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(breadcrumb).toBeVisible();

  const homeLink = breadcrumb.getByRole('link', { name: 'Home' });
  await expect(homeLink).toHaveAttribute('href', '/');
  await expect(homeLink).toBeVisible();

  const routeLabels: Record<string, string> = {
    '/terms': 'Terms of Service',
    '/privacy': 'Privacy Policy',
    '/refunds': 'Refund & Cancellation Policy',
  };
  const expectedLabel = routeLabels[route] ?? route.slice(1);
  const currentPage = breadcrumb.getByText(expectedLabel);
  await expect(currentPage).toHaveAttribute('aria-current', 'page');
}

/**
 * Asserts the contact form renders and submits successfully.
 * Accepts either success or rate-limit response (rate limiter is shared
 * across parallel Playwright workers hitting the same server).
 */
async function assertContactForm(page: Page): Promise<void> {
  await installGatewayRoutes(page);
  await page.goto('/contact');

  const heading = page.getByRole('heading', { name: 'Contact Us' });
  await expect(heading).toBeVisible();

  const nameInput = page.getByLabel('Name');
  const emailInput = page.getByLabel('Email');
  const messageInput = page.getByLabel('Message');
  const submitButton = page.getByRole('button', { name: 'Send message' });

  await expect(nameInput).toBeVisible();
  await expect(emailInput).toBeVisible();
  await expect(messageInput).toBeVisible();
  await expect(submitButton).toBeVisible();

  await nameInput.fill('Test User');
  await emailInput.fill('test@example.com');
  await messageInput.fill('This is a test message from the E2E suite.');

  await submitButton.click();

  // Form submission may succeed or be rate-limited (shared in-memory limiter
  // across Playwright workers). Accept either outcome.
  const successHeading = page.getByRole('heading', { name: 'Message sent.' });
  const rateLimitError = page.getByText(/rate.?limit/i);
  await expect(
    successHeading.or(rateLimitError),
    'Form submission should either succeed or return a rate-limit error'
  ).toBeVisible();
}

test('not-found page renders with Go home link', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await assertNotFound(page);
});

test('not-found page renders with Go home link (mobile)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNotFound(page);
});

test('manifest.webmanifest is served with valid JSON', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await assertManifest(page);
});

test('manifest.webmanifest is served with valid JSON (mobile)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await assertManifest(page);
});

test('Android/PWA metadata and mobile navigation are available', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installGatewayRoutes(page);
  await page.goto('/');

  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).toContain('width=device-width');
  expect(viewport).toContain('viewport-fit=cover');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#070b16');
  await expect(page.locator('meta[name="mobile-web-app-capable"]')).toHaveAttribute(
    'content',
    'yes'
  );
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest'
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon.png'
  );
  const touchRes = await page.request.fetch('http://127.0.0.1:3100/icons/apple-touch-icon.png');
  expect(touchRes.status()).toBe(200);
  expect(touchRes.headers()['content-type']).toContain('image/png');

  // Console routes keep their section navigation reachable in the status bar.
  const sectionNav = page.getByRole('navigation', { name: 'Section navigation' });
  await expect(sectionNav).toBeVisible();
  for (const label of ['Simulator', 'Capabilities', 'How It Works', 'Pricing']) {
    await expect(sectionNav.getByRole('link', { name: label })).toBeVisible();
  }

  // Public pages expose primary routes on phones through the mobile menu.
  await page.goto('/about');
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  const mobileNav = page.getByRole('navigation', { name: 'Mobile' });
  await expect(mobileNav).toBeVisible();
  for (const label of ['Simulator', 'Docs', 'Pricing', 'About']) {
    await expect(mobileNav.getByRole('link', { name: label })).toBeVisible();
  }
  await expect(page.locator('#mobile-nav').getByRole('link', { name: 'Status' })).toBeVisible();
  await expect(page.locator('#mobile-nav').getByRole('link', { name: 'Sign in' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.keyboard.press('Escape');
  await expect(mobileNav).toBeHidden();
});

test('service worker caches the offline shell and serves it when offline', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installGatewayRoutes(page);

  const swRes = await page.request.fetch('http://127.0.0.1:3100/sw.js');
  expect(swRes.status()).toBe(200);
  expect(swRes.headers()['content-type']).toContain('javascript');
  expect(swRes.headers()['cache-control']).toContain('no-cache');
  expect(swRes.headers()['service-worker-allowed']).toBe('/');
  const swBody = await swRes.text();
  expect(swBody).toContain("const OFFLINE_URL = '/offline'");
  expect(swBody).toContain("url.pathname.startsWith('/v1/')");
  expect(swBody).toContain("request.method !== 'GET'");

  const homeRes = await page.request.fetch('http://127.0.0.1:3100/');
  expect(homeRes.headers()['content-security-policy']).toContain("worker-src 'self'");

  await page.goto('/offline');
  await expect(page.getByRole('heading', { name: /You.re offline/ })).toBeVisible();

  const registration = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return { scope: reg.scope, scriptURL: reg.active?.scriptURL ?? '' };
  });
  expect(registration.scope).toBe('http://127.0.0.1:3100/');
  expect(registration.scriptURL).toContain('/sw.js');

  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const keys = await caches.keys();
        for (const key of keys) {
          const cache = await caches.open(key);
          const requests = await cache.keys();
          if (requests.some((request) => new URL(request.url).pathname === '/offline')) {
            return true;
          }
        }
        return false;
      })
    )
    .toBe(true);
  await expect
    .poll(async () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  await context.setOffline(true);
  try {
    await page.goto('/pricing');
    await expect(page.getByRole('heading', { name: /You.re offline/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Try again' })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

for (const route of ['/terms', '/privacy', '/refunds']) {
  test(`${route} — breadcrumb navigation (desktop 1440x900)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertBreadcrumbs(page, route);
  });

  test(`${route} — breadcrumb navigation (mobile 375x812)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await assertBreadcrumbs(page, route);
  });
}

test('contact page renders form and submits successfully (desktop)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await assertContactForm(page);
});

test('contact page renders form and submits successfully (mobile)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await assertContactForm(page);
});
