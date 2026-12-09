import { NextResponse } from "next/server";
import { googleOAuth } from "@/lib/google";
import { getSession } from "@/lib/session";
import { randomBytes } from "crypto";
export const runtime = "nodejs";
export async function GET() {
  try {
    const s=await getSession(); const state=randomBytes(24).toString("hex"); s.oauthState=state; await s.save();
    const url=googleOAuth().generateAuthUrl({access_type:"offline",prompt:"consent",scope:["https://www.googleapis.com/auth/gmail.modify","https://www.googleapis.com/auth/gmail.send"],state});
    return NextResponse.redirect(url);
  } catch(e) { return NextResponse.redirect(new URL("/?error="+encodeURIComponent(e instanceof Error?e.message:"Google OAuth non configuré"),process.env.NEXT_PUBLIC_APP_URL||"http://localhost:3000")); }
}
