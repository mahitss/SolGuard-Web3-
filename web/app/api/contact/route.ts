import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Simple in-memory rate limiter: 5 submissions per 5 minutes per IP
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

function checkRateLimit(ip: string): { allowed: boolean; retryAfter?: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count++;
  return { allowed: true };
}

function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

async function sendEmail({
  to,
  subject,
  text,
  html,
}: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ ok: boolean; error?: string }> {
  // Production email provider integration point.
  // Set RESEND_API_KEY or SENDGRID_API_KEY to enable real email delivery.
  const resendKey = process.env.RESEND_API_KEY;
  const sendgridKey = process.env.SENDGRID_API_KEY;

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "SolGuard <noreply@solguard-web.vercel.app>",
          to: [to],
          subject,
          text,
          html,
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `resend: ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `resend: ${err}` };
    }
  }

  if (sendgridKey) {
    try {
      const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sendgridKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: to }] }],
          from: { email: "noreply@solguard-web.vercel.app", name: "SolGuard" },
          subject,
          content: [
            { type: "text/plain", value: text },
            ...(html ? [{ type: "text/html", value: html }] : []),
          ],
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `sendgrid: ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `sendgrid: ${err}` };
    }
  }

  // No provider configured: log and accept (for local development).
  // eslint-disable-next-line no-console
  console.log(
    `[contact] to=${to} subject=${subject} text_len=${text?.length ?? 0}`,
  );
  return { ok: true };
}

export async function POST(req: Request) {
  try {
    const forwarded = req.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : "unknown";

    const limit = checkRateLimit(ip);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "rate_limited",
            message: `Too many requests. Retry after ${limit.retryAfter ?? 5} seconds.`,
          },
        },
        { status: 429 },
      );
    }

    const body = await req.json();
    const { name, email, message } = body as {
      name?: string;
      email?: string;
      message?: string;
    };

    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json(
        { error: { code: "invalid_name", message: "A valid name is required." } },
        { status: 400 },
      );
    }

    if (!email || typeof email !== "string" || !validateEmail(email)) {
      return NextResponse.json(
        { error: { code: "invalid_email", message: "A valid email is required." } },
        { status: 400 },
      );
    }

    if (!message || typeof message !== "string" || message.trim().length < 5) {
      return NextResponse.json(
        {
          error: {
            code: "invalid_message",
            message: "A valid message is required.",
          },
        },
        { status: 400 },
      );
    }

    if (message.length > 5000) {
      return NextResponse.json(
        {
          error: {
            code: "message_too_long",
            message: "Message must be under 5000 characters.",
          },
        },
        { status: 400 },
      );
    }

    const emailResult = await sendEmail({
      to: "support@solguard-web.vercel.app",
      subject: `Contact form: ${name.trim()}`,
      text: `From: ${name.trim()} (${email.trim()})\n\n${message.trim()}`,
      html: `
        <p><strong>From:</strong> ${name.trim()} (${email.trim()})</p>
        <p>${message.trim().replace(/\n/g, "<br>")}</p>
      `,
    });

    if (!emailResult.ok) {
      // Don't echo provider errors to client
      // eslint-disable-next-line no-console
      console.error(`[contact] email delivery failed: ${emailResult.error}`);
      return NextResponse.json(
        {
          error: {
            code: "email_failed",
            message: "Could not send message. Please try again later.",
          },
        },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_body", message: "Request body must be valid JSON." } },
      { status: 400 },
    );
  }
}
