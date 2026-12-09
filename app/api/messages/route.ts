import { NextRequest, NextResponse } from "next/server";
import { gmailClient } from "@/lib/google";
import { getSession } from "@/lib/session";
import { decodeBase64, header, stripHtml } from "@/lib/mail";
export const runtime = "nodejs";
function googleBody(p:any):string { if(!p)return "";if(p.mimeType==="text/plain"&&p.body?.data)return decodeBase64(p.body.data);if(p.mimeType==="text/html"&&p.body?.data)return stripHtml(decodeBase64(p.body.data));for(const part of p.parts||[]){const body=googleBody(part);if(body)return body;}return ""; }
export async function GET(req:NextRequest) {
 try {
  const s=await getSession();if(!s.email||!s.provider)return NextResponse.json({error:"NOT_CONNECTED"},{status:401});
  const folder=req.nextUrl.searchParams.get("folder")||"inbox";let messages:any[]=[];
  if(s.provider==="google"){
   const gmail=await gmailClient();const queries:Record<string,string>={inbox:"in:inbox",starred:"is:starred",sent:"in:sent",drafts:"in:drafts",archive:"-in:inbox -in:sent -in:trash -in:drafts",trash:"in:trash"};
   const list=await gmail.users.messages.list({userId:"me",q:queries[folder]||"in:inbox",maxResults:50});
   for(const item of list.data.messages||[]){if(!item.id)continue;const d=await gmail.users.messages.get({userId:"me",id:item.id,format:"full"});const p=d.data.payload;const hs=p?.headers||[];const from=header(hs,"From");const match=from.match(/^(.*?)\s*<([^>]+)>$/);const labels=d.data.labelIds||[];messages.push({id:item.id,sender:(match?.[1]||from).replace(/"/g,""),email:match?.[2]||from,subject:header(hs,"Subject")||"(Sans objet)",preview:d.data.snippet||"",body:googleBody(p),time:header(hs,"Date"),unread:labels.includes("UNREAD"),star:labels.includes("STARRED"),folder});}
  } else {
   const token=s.accessToken;if(!token)return NextResponse.json({error:"Session Microsoft expirée, reconnectez-vous."},{status:401});
   const folders:Record<string,string>={inbox:"inbox",starred:"inbox",sent:"sentitems",drafts:"drafts",archive:"archive",trash:"deleteditems"};
   const url=new URL("https://graph.microsoft.com/v1.0/me/mailFolders/"+(folders[folder]||"inbox")+"/messages");
   url.searchParams.set("$top","50");url.searchParams.set("$orderby","receivedDateTime desc");url.searchParams.set("$select","id,subject,from,body,bodyPreview,receivedDateTime,isRead,flag");
   const r=await fetch(url,{headers:{Authorization:"Bearer "+token}});if(!r.ok)throw new Error("Microsoft Graph : "+r.status);
   const data=await r.json();messages=(data.value||[]).filter((m:any)=>folder!=="starred"||m.flag?.flagStatus==="flagged").map((m:any)=>({id:m.id,sender:m.from?.emailAddress?.name||m.from?.emailAddress?.address||"Expéditeur inconnu",email:m.from?.emailAddress?.address||"",subject:m.subject||"(Sans objet)",preview:m.bodyPreview||"",body:stripHtml(m.body?.content||""),time:m.receivedDateTime,unread:!m.isRead,star:m.flag?.flagStatus==="flagged",folder}));
  }
  return NextResponse.json({messages});
 } catch(e) {const msg=e instanceof Error?e.message:"Erreur de lecture.";return NextResponse.json({error:msg==="NOT_CONNECTED"?"Compte non connecté.":msg},{status:500});}
}
