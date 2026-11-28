import { NextRequest, NextResponse } from "next/server";
import { authenticateUser } from "@/lib/pqc/auth-store";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    if (!body.email || !body.password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }
    const result = authenticateUser(body.email, body.password);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 401 });
    }
    return NextResponse.json({ user: result.user, authenticated: true });
  } catch {
    return NextResponse.json({ error: "Invalid login payload." }, { status: 400 });
  }
}
