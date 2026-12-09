import { NextRequest, NextResponse } from "next/server";
import { googleOAuth } from "@/lib/google";
import { getSession } from "@/lib/session";
export const runtime = "nodejs";
export async function GET(req:NextRequest) {
  const s=await getSession(); const state=req.nextUrl.searchParams.get("state"); const code=req.nextUrl.searchParams.get("code");
  if(!code || !state || state!==s.oauthState) return NextResponse.redirect(new URL("/?error=Connexion%20Google%20refus%C3%A9e",req.url));
  try {
    const {tokens}=await googleOAuth().getToken(code); const oauth=googleOAuth(); oauth.setCredentials(tokens);
    const {google}=await import("googleapis"); const gmail=google.gmail({version:"v1",auth:oauth});
    const profile=await gmail.users.getProfile({userId:"me"});
    s.provider="google";s.email=profile.data.emailAddress||"";s.accessToken=tokens.access_token||undefined;s.googleRefreshToken=tokens.refresh_token||undefined;s.expiresAt=tokens.expiry_date||undefined;s.oauthState=undefined;await s.save();
    return NextResponse.redirect(new URL("/",req.url));
  } catch(e) { return NextResponse.redirect(new URL("/?error="+encodeURIComponent(e instanceof Error?e.message:"Erreur Google"),req.url)); }
}
