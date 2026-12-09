import { NextResponse } from "next/server";
import { ConfidentialClientApplication } from "@azure/msal-node";
import { getSession } from "@/lib/session";
import { randomBytes } from "crypto";
export const runtime = "nodejs";
export async function GET() {
  try {
    const id=process.env.MICROSOFT_CLIENT_ID, secret=process.env.MICROSOFT_CLIENT_SECRET, redirect=process.env.MICROSOFT_REDIRECT_URI;
    if(!id||!secret||!redirect) throw new Error("Configuration Microsoft OAuth manquante.");
    const s=await getSession();const state=randomBytes(24).toString("hex");s.oauthState=state;await s.save();
    const app=new ConfidentialClientApplication({auth:{clientId:id,authority:"https://login.microsoftonline.com/common",clientSecret:secret}});
    const url=await app.getAuthCodeUrl({redirectUri:redirect,scopes:["User.Read","Mail.ReadWrite","Mail.Send","offline_access"],state,prompt:"select_account"});
    return NextResponse.redirect(url);
  } catch(e) { return NextResponse.redirect(new URL("/?error="+encodeURIComponent(e instanceof Error?e.message:"Microsoft OAuth non configuré"),process.env.NEXT_PUBLIC_APP_URL||"http://localhost:3000")); }
}
