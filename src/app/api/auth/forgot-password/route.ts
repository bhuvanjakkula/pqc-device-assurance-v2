import { NextRequest, NextResponse } from "next/server";
import { createPasswordResetToken, userStore } from "@/lib/pqc/auth-store";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { email?: string };
    const email = body.email?.trim().toLowerCase() ?? "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Please enter a valid registered email address." }, { status: 400 });
    }

    const isRegistered = userStore.has(email);
    const token = createPasswordResetToken(email);
    const origin = request.nextUrl.origin;
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;

    let emailDispatched = false;
    const resendKey = process.env.RESEND_API_KEY;
    if (resendKey && isRegistered) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.PQC_MAIL_FROM ?? "PQC Device Assurance <contact@apolloaiglobalcompany.com>",
            to: [email],
            subject: "Reset your PQC Device Assurance password",
            html: `<p>You requested a password reset for your PQC Device Assurance account.</p><p><a href="${resetUrl}">Click here to set your new password</a> (link valid for 30 minutes).</p><p>Need help? Contact <a href="mailto:contact@apolloaiglobalcompany.com">contact@apolloaiglobalcompany.com</a>.</p>`,
          }),
        });
        emailDispatched = res.ok;
      } catch {
        emailDispatched = false;
      }
    }

    return NextResponse.json({
      ok: true,
      email,
      registered: isRegistered,
      emailDispatched,
      resetUrl,
      token,
      expiresInMinutes: 30,
      supportEmail: "contact@apolloaiglobalcompany.com",
      message: emailDispatched
        ? `Password reset link sent to ${email}. Check your inbox to set a new password.`
        : `Password reset link generated for ${email}. Use the secure reset link below to set your new password (configure RESEND_API_KEY in Vercel env for automated SMTP/email dispatch).`,
    });
  } catch {
    return NextResponse.json({ error: "Failed to process forgot-password request." }, { status: 400 });
  }
}
