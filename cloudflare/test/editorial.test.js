import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
// Test the actual editorial code without the Cloudflare-only module or network.
const source=(await readFile(new URL("../src/worker.js",import.meta.url),"utf8"))
 .replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
 .replace('import { XMLParser } from "fast-xml-parser";','class XMLParser {}');
const {score,format,rssMedia,telegramMedia,mediaList,send}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
test("editorial exclusions and priority",()=>{
 assert.equal(score("تعطیلی مدارس به دلیل بارش برف",""),0);
 assert.equal(score("تیم ملی فوتبال ایران",""),0);
 assert.equal(score("وزارت کشور وقوع تصادف را اعلام کرد",""),0);
 assert.ok(score("وزارت خارجه ایران حمله سایبری را تایید کرد","")>score("بانک مرکزی نرخ ارز را اعلام کرد",""));
});
test("approved format, no hashtags or publisher footer",()=>{
 const out=format("مقام مسئول هشدار داد افزایش حملات سایبری می‌تواند دسترسی مردم به حساب‌های بانکی را مختل کند.","این اختلال ممکن است در هفته‌های آینده رخ دهد. برداشت پول نقد نیز ممکن است با محدودیت مواجه شود.");
 assert.ok(out.startsWith("🔘مقام مسئول هشدار داد *افزایش"));
 assert.ok(out.includes("برداشت پول نقد"));
 assert.equal(out.split("\n").length,2);
 assert.ok(out.endsWith("@Rasadefori"));
 assert.ok(!out.includes("#"));
 assert.equal(format("رویترز اعلام کرد مذاکرات آغاز شده است",""),"");
});

test("extract original media and prefer supported video",()=>{
 const m=rssMedia({enclosure:{"@_url":"https://news.example.org/clip.mp4","@_type":"video/mp4","@_length":"1000"},"media:thumbnail":{"@_url":"https://news.example.org/p.jpg"}},"https://news.example.org/rss");
 assert.deepEqual(m.map(x=>x.kind),["video","photo"]);
 assert.equal(mediaList([{url:"http://news.example.org/x.jpg",type:"image"},{url:"https://news.example.org/x.mp4",type:"video",size:51*1024*1024}],"https://news.example.org").length,0);
 assert.equal(mediaList([{url:"https://news.example.org/x.mp4",type:"video",size:50*1024*1024}],"https://news.example.org").length,1);
 const t=telegramMedia('<a class="tgme_widget_message_photo_wrap" style="background-image:url(\'https://cdn.example.org/p.jpg\')"></a><video src="https://cdn.example.org/v.mp4"></video>',"https://t.me/test/1");
 assert.deepEqual(t.map(x=>x.kind),["video","photo"]);
});
test("media captions, explicit rejection fallback, no ambiguous retry",async()=>{
 const old=globalThis.fetch,calls=[];
 const env={BALE_TOKEN:"test-only",BALE_CHAT_ID:"@test"};
 try{
  globalThis.fetch=async(url,opt)=>{calls.push([url.split("/").pop(),JSON.parse(opt.body)]);return Response.json({ok:true});};
  assert.equal(await send(env,"caption",[{kind:"video",url:"https://news.example.org/v.mp4"}]),"video");
  assert.deepEqual(calls[0],["sendVideo",{chat_id:"@test",video:"https://news.example.org/v.mp4",caption:"caption"}]);
  calls.length=0;
  globalThis.fetch=async(url,opt)=>{calls.push(url.split("/").pop());return calls.length===1?Response.json({ok:false,error_code:400},{status:400}):Response.json({ok:true});};
  assert.equal(await send(env,"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}]),"text");
  assert.deepEqual(calls,["sendPhoto","sendMessage"]);
  calls.length=0;
  globalThis.fetch=async(url)=>{calls.push(url.split("/").pop());throw Error("timeout");};
  await assert.rejects(send(env,"caption",[{kind:"photo",url:"https://news.example.org/p.jpg"}]));
  assert.equal(calls.length,1);
 }finally{globalThis.fetch=old;}
});
