import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, email, message } = body as {
      name?: string;
      email?: string;
      message?: string;
    };

    if (!name || !email || !message) {
      return NextResponse.json(
        { error: { code: "missing_fields", message: "name, email, and message are required." } },
        { status: 400 },
      );
    }

    // In production, this would forward to an email provider (Resend, SendGrid, etc.).
    // For now, log the contact submission without echoing sensitive data.
    // eslint-disable-next-line no-console
    console.log(
      `[contact] name=${name} email=${email.replace(/./g, "*")} message_len=${message.length}`,
    );

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_body", message: "Request body must be valid JSON." } },
      { status: 400 },
    );
  }
}
