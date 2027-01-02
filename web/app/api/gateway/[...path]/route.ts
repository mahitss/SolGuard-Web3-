import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 1_100_000;
const UPSTREAM_TIMEOUT_MS = 10_000;

const ALLOWED_METHODS = new Map<string, string>([
  ['/health', 'GET'],
  ['/v1/billing/status', 'GET'],
  ['/v1/simulate', 'POST'],
  ['/v1/decode-evaluate', 'POST'],
]);

function errorResponse(status: number, code: string, message: string): NextResponse {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { 'cache-control': 'no-store' } }
  );
}

function resolveGatewayBaseUrl(): string | null {
  const raw = [process.env.SOLGUARD_GATEWAY_URL, process.env.NEXT_PUBLIC_GATEWAY_URL]
    .map((value) => value?.trim())
    .find((value): value is string => typeof value === 'string' && value.length > 0);
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

async function proxyRequest(
  request: Request,
  context: { params: Promise<{ path?: string[] }> }
): Promise<Response> {
  const { path: segments } = await context.params;
  const path = segments && segments.length > 0 ? `/${segments.join('/')}` : '';
  const method = request.method.toUpperCase();
  const allowedMethod = ALLOWED_METHODS.get(path);

  if (!allowedMethod) {
    return errorResponse(404, 'not_found', 'Route not found.');
  }
  if (method !== allowedMethod) {
    return errorResponse(405, 'method_not_allowed', 'Method not allowed.');
  }

  const baseUrl = resolveGatewayBaseUrl();
  if (!baseUrl) {
    return errorResponse(
      503,
      'gateway_not_configured',
      'The gateway proxy is not configured. Set SOLGUARD_GATEWAY_URL or NEXT_PUBLIC_GATEWAY_URL.'
    );
  }

  let body: string | undefined;
  if (method === 'POST') {
    body = await request.text();
    if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
      return errorResponse(
        413,
        'payload_too_large',
        "The request body is larger than the gateway's 1 MiB limit."
      );
    }
  }

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) {
    headers.set('content-type', contentType);
  }
  const accept = request.headers.get('accept');
  if (accept) {
    headers.set('accept', accept);
  }
  const accountId = request.headers.get('x-account-id');
  if (accountId) {
    headers.set('x-account-id', accountId);
  }

  // The browser may provide its own key (memory-only console field). Otherwise
  // use the server-only key so public visitors can run the hosted demo without
  // ever seeing a credential. GET /health stays unauthenticated.
  if (path !== '/health') {
    const browserKey = request.headers.get('x-api-key')?.trim();
    const serverKey = process.env.SOLGUARD_GATEWAY_API_KEY?.trim();
    const apiKey = browserKey && browserKey.length > 0 ? browserKey : serverKey;
    if (apiKey && apiKey.length > 0) {
      headers.set('x-api-key', apiKey);
    }
  }

  const search = new URL(request.url).search;
  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}${path}${search}`, {
      method,
      headers,
      body: method === 'POST' ? body : undefined,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      return errorResponse(
        504,
        'gateway_timeout',
        'The gateway proxy timed out waiting for the gateway.'
      );
    }
    return errorResponse(
      502,
      'gateway_unreachable',
      'The gateway could not be reached from the server proxy.'
    );
  }

  const upstreamBody = await upstream.text();
  const responseHeaders = new Headers({
    'content-type': upstream.headers.get('content-type') ?? 'application/json',
    'cache-control': 'no-store',
  });
  return new NextResponse(upstreamBody, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ path?: string[] }> }
): Promise<Response> {
  return proxyRequest(request, context);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ path?: string[] }> }
): Promise<Response> {
  return proxyRequest(request, context);
}
