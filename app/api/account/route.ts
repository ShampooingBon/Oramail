import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
export const runtime = "nodejs";
export async function GET() {
  const s = await getSession();
  return NextResponse.json({ account: s.email && s.provider ? { email: s.email, provider: s.provider === "google" ? "Google" : "Microsoft" } : null });
}
