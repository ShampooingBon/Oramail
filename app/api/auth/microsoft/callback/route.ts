import {NextRequest,NextResponse} from "next/server";
import {getSession} from "@/lib/session";
export const runtime="nodejs";
export async function GET(req:NextRequest){
 const s=await getSession();const state=req.nextUrl.searchParams.get("state");const code=req.nextUrl.searchParams.get("code");
 if(!code||!state||state!==s.oauthState)return NextResponse.redirect(new URL("/?error=Connexion%20Microsoft%20refus%C3%A9e",req.url));
 try{
  const id=process.env.MICROSOFT_CLIENT_ID,secret=process.env.MICROSOFT_CLIENT_SECRET,redirect=process.env.MICROSOFT_REDIRECT_URI;
  if(!id||!secret||!redirect)throw new Error("Configuration Microsoft OAuth manquante.");
  const form=new URLSearchParams({client_id:id,client_secret:secret,grant_type:"authorization_code",code,redirect_uri:redirect,scope:"openid profile email offline_access User.Read Mail.ReadWrite Mail.Send"});
  const tokenRes=await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});
  const token=await tokenRes.json();if(!tokenRes.ok||!token.access_token)throw new Error(token.error_description||"Microsoft n'a pas fourni de jeton.");
  const profile=await fetch("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName",{headers:{Authorization:"Bearer "+token.access_token}});
  if(!profile.ok)throw new Error("Impossible de récupérer le profil Microsoft.");
  const p=await profile.json();s.provider="microsoft";s.email=p.mail||p.userPrincipalName;s.accessToken=token.access_token;s.refreshToken=token.refresh_token;s.expiresAt=Date.now()+Number(token.expires_in||3600)*1000;s.oauthState=undefined;await s.save();
  return NextResponse.redirect(new URL("/",req.url));
 }catch(e){return NextResponse.redirect(new URL("/?error="+encodeURIComponent(e instanceof Error?e.message:"Erreur Microsoft"),req.url));}
}