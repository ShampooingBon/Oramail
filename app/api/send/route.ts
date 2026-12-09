import { NextRequest,NextResponse } from "next/server";
import { gmailClient } from "@/lib/google";
import { getSession } from "@/lib/session";
import { graphToken } from "@/lib/microsoft";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 try{const s=await getSession();if(!s.email||!s.provider)return NextResponse.json({error:"Compte non connecté."},{status:401});
 const {to,subject,body}=await req.json();if(typeof to!=="string"||!to.includes("@")||typeof body!=="string"||!body.trim())return NextResponse.json({error:"Destinataire et message obligatoires."},{status:400});
 if(s.provider==="google"){const gmail=await gmailClient();const raw=["To: "+to,"Subject: "+(subject||""),"MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","",body].join("\r\n");const encoded=Buffer.from(raw).toString("base64url");await gmail.users.messages.send({userId:"me",requestBody:{raw:encoded}});}
 else{const token=await graphToken();const r=await fetch("https://graph.microsoft.com/v1.0/me/sendMail",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({message:{subject:subject||"",body:{contentType:"Text",content:body},toRecipients:[{emailAddress:{address:to}}]},saveToSentItems:true})});if(!r.ok)throw new Error("Échec d'envoi Microsoft ("+r.status+").");}
 return NextResponse.json({ok:true});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Envoi impossible."},{status:500});}
}
