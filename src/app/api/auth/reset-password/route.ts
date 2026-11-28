import { NextRequest, NextResponse } from "next/server";
import { updateUserPassword, verifyPasswordResetToken } from "@/lib/pqc/auth-store";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      token?: string;
      newPassword?: string;
      confirmPassword?: string;
    };

    if (!body.token || !body.newPassword || !body.confirmPassword) {
      return NextResponse.json(
        { error: "Reset token, new password, and confirmation password are required." },
        { status: 400 }
      );
    }

    if (body.newPassword !== body.confirmPassword) {
      return NextResponse.json(
        { error: "New password and confirmation password do not match." },
        { status: 400 }
      );
    }

    if (body.newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const verification = verifyPasswordResetToken(body.token);
    if (!verification.valid) {
      return NextResponse.json({ error: verification.error }, { status: 400 });
    }

    const updated = updateUserPassword(verification.email, body.newPassword);
    if (!updated.ok) {
      return NextResponse.json({ error: updated.error }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      email: verification.email,
      message: `Password updated successfully for ${verification.email}. You can now sign in with your new password.`,
    });
  } catch {
    return NextResponse.json({ error: "Failed to reset password." }, { status: 400 });
  }
}
