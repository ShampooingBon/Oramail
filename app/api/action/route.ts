import {NextRequest,NextResponse} from "next/server";
import {gmailClient} from "@/lib/google";
import {getSession} from "@/lib/session";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 try{
  const s=await getSession();if(!s.email||!s.provider)return NextResponse.json({error:"Compte non connecté."},{status:401});
  const {id,action,value}=await req.json();if(typeof id!=="string"||!id)return NextResponse.json({error:"Message invalide."},{status:400});
  if(s.provider==="google"){
   const gmail=await gmailClient();let add:string[]=[],remove:string[]=[];
   if(action==="read"){(value?add:remove).push("UNREAD");}
   else if(action==="star"){(value?add:remove).push("STARRED");}
   else if(action==="archive")remove.push("INBOX");
   else if(action==="delete"){add.push("TRASH");remove.push("INBOX");}
   else return NextResponse.json({error:"Action inconnue."},{status:400});
   await gmail.users.messages.modify({userId:"me",id,requestBody:{addLabelIds:add,removeLabelIds:remove}});
  }else{
   if(!s.accessToken)throw new Error("Session Microsoft expirée, reconnectez-vous.");
   const base="https://graph.microsoft.com/v1.0/me/messages/"+encodeURIComponent(id);let r:Response;
   if(action==="read")r=await fetch(base,{method:"PATCH",headers:{Authorization:"Bearer "+s.accessToken,"Content-Type":"application/json"},body:JSON.stringify({isRead:!value})});
   else if(action==="star")r=await fetch(base+"/flag",{method:"PATCH",headers:{Authorization:"Bearer "+s.accessToken,"Content-Type":"application/json"},body:JSON.stringify({flag:{flagStatus:value?"flagged":"notFlagged"}})});
   else if(action==="archive"||action==="delete")r=await fetch(base+"/move",{method:"POST",headers:{Authorization:"Bearer "+s.accessToken,"Content-Type":"application/json"},body:JSON.stringify({destinationId:action==="archive"?"archive":"deleteditems"})});
   else return NextResponse.json({error:"Action inconnue."},{status:400});
   if(!r.ok)throw new Error("Action Microsoft impossible ("+r.status+").");
  }
  return NextResponse.json({ok:true});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Action impossible."},{status:500});}
}