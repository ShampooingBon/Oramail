import {getSession} from "./session";
export async function graphToken(){
 const s=await getSession();if(s.provider!=="microsoft"||!s.email)throw new Error("Compte Microsoft non connecté.");
 if(s.accessToken&&s.expiresAt&&s.expiresAt>Date.now()+120000)return s.accessToken;
 if(!s.refreshToken)throw new Error("Session Microsoft expirée, reconnectez-vous.");
 const id=process.env.MICROSOFT_CLIENT_ID,secret=process.env.MICROSOFT_CLIENT_SECRET;if(!id||!secret)throw new Error("Configuration Microsoft OAuth manquante.");
 const form=new URLSearchParams({client_id:id,client_secret:secret,grant_type:"refresh_token",refresh_token:s.refreshToken,scope:"openid profile email offline_access User.Read Mail.ReadWrite Mail.Send"});
 const r=await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});const d=await r.json();if(!r.ok||!d.access_token)throw new Error("Impossible de renouveler la session Microsoft. Reconnectez-vous.");
 s.accessToken=d.access_token;s.refreshToken=d.refresh_token||s.refreshToken;s.expiresAt=Date.now()+Number(d.expires_in||3600)*1000;await s.save();return s.accessToken;
}