// Download once. Never ask Bale to fetch a URL that might change after validation.
export async function readMedia(response, kind) {
 const video=kind==="video", max=(video?50:5)*1024*1024;
 if(response.status!==200||!response.body||Number(response.headers.get("content-length"))>max){
  await response.body?.cancel(); return null;
 }
 const reader=response.body.getReader(), chunks=[];
 let n=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  n+=value.length;
  if(n>max){await reader.cancel();return null;}
  chunks.push(value);
 }
 if(n<12)return null;
 const blob=new Blob(chunks);
 const bytes=new Uint8Array(await blob.slice(0,32).arrayBuffer());
 const tag=String.fromCharCode(...bytes);
 let type="";
 if(video){
  if(/^....ftyp(?:isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)/s.test(tag)&&new DataView(bytes.buffer).getUint32(0)<=n)type="video/mp4";
 }else if(tag.startsWith("\xff\xd8\xff"))type="image/jpeg";
 else if(tag.startsWith("\x89PNG\r\n\x1a\n")&&tag.slice(12,16)==="IHDR")type="image/png";
 else if(/^RIFF....WEBPVP8/s.test(tag))type="image/webp";
 const declared=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
 if(!type||declared&&declared!=="application/octet-stream"&&declared!==type)return null;
 return blob.slice(0,n,type);
}

export async function charge(storage,name,limit,units=1){
 const day=new Date().toISOString().slice(0,10);
 const key="usage:"+name;
 const previous=await storage.get(key);
 const used=previous?.day===day?previous.used:0;
 if(!Number.isSafeInteger(limit)||used+units>limit)return false;
 await storage.put(key,{day,used:used+units});
 return true;
}

export async function record(storage,event){
 const history=await storage.get("history")||[];
 // Keep entries small and separate from the deduplication index.
 const id=event.id||crypto.randomUUID();
 const expired=history.splice(249);
 await storage.put("post:"+id,{...event,id});
 await storage.put("history",[id,...history]);
 if(expired.length)await storage.delete(expired.map(k=>"post:"+k));
 return id;
}
export async function historyPage(storage,page){
 const index=await storage.get("history")||[];
 const keys=index.slice(page*50,page*50+50).map(id=>"post:"+id);
 const data=keys.length?await storage.get(keys):new Map();
 return {history:keys.map(k=>data.get(k)).filter(Boolean),total:index.length};
}
