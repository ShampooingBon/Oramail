import { NextRequest, NextResponse } from "next/server";
import { ConfidentialClientApplication } from "@azure/msal-node";
import { getSession } from "@/lib/session";
export const runtime = "nodejs";
export async function GET(req:NextRequest) {
  const s=await getSession();const state=req.nextUrl.searchParams.get("state");const code=req.nextUrl.searchParams.get("code");
  if(!code||!state||state!==s.oauthState) return NextResponse.redirect(new URL("/?error=Connexion%20Microsoft%20refus%C3%A9e",req.url));
  try {
    const id=process.env.MICROSOFT_CLIENT_ID,secret=process.env.MICROSOFT_CLIENT_SECRET,redirect=process.env.MICROSOFT_REDIRECT_URI;
    if(!id||!secret||!redirect) throw new Error("Configuration Microsoft OAuth manquante.");
    const app=new ConfidentialClientApplication({auth:{clientId:id,authority:"https://login.microsoftonline.com/common",clientSecret:secret}});
    const result=await app.acquireTokenByCode({code,redirectUri:redirect,scopes:["User.Read","Mail.ReadWrite","Mail.Send","offline_access"]});
    if(!result?.accessToken) throw new Error("Microsoft n'a pas fourni de jeton.");
    const profile=await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName",{headers:{Authorization:"Bearer "+result.accessToken}});
    if(!profile.ok) throw new Error("Impossible de récupérer le profil Microsoft.");
    const p=await profile.json();s.provider="microsoft";s.email=p.mail||p.userPrincipalName;s.accessToken=result.accessToken;s.refreshToken=result.account?.homeAccountId;s.expiresAt=result.expiresOn?.getTime();s.oauthState=undefined;await s.save();
    return NextResponse.redirect(new URL("/",req.url));
  } catch(e) { return NextResponse.redirect(new URL("/?error="+encodeURIComponent(e instanceof Error?e.message:"Erreur Microsoft"),req.url)); }
}
