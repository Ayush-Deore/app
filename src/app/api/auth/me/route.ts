import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth/session";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  return NextResponse.json({ user: auth });
}

