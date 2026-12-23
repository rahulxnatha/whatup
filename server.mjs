import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import webpush from 'web-push';
const env=process.env, port=Number(env.PORT||8787),origin=env.PUBLIC_ORIGIN||'http://localhost:'+port;
const normalized=new URL(origin);
if(normalized.origin!==origin||!['https:','http:'].includes(normalized.protocol)||normalized.protocol==='http:'&&!['localhost','127.0.0.1'].includes(normalized.hostname))throw Error('Use a bare HTTPS origin, or localhost for testing.');
const configured=!!(env.APPS_SCRIPT_URL&&env.VAPID_PRIVATE_KEY&&env.VAPID_PUBLIC_KEY&&env.VAPID_SUBJECT&&/^[a-f0-9]{64}$/.test(env.WHATUP_RELAY_SECRET||''));
if(configured){const u=new URL(env.APPS_SCRIPT_URL);if(u.origin!=='https://script.google.com'||!/^\/macros\/s\/[\w-]+\/exec$/.test(u.pathname))throw Error('Invalid Apps Script deployment URL');webpush.setVapidDetails(env.VAPID_SUBJECT,env.VAPID_PUBLIC_KEY,env.VAPID_PRIVATE_KEY);}
const assets={'/':'index.html','/app.js':'app.js','/ui.css':'ui.css','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.png':'icon.png','/icon-512.png':'icon-512.png','/cover.jpg':'cover.jpg'};
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png',jpg:'image/jpeg'};
const actions=new Set(['join','sync','read','send','chat','invite','link','push','signout']);
export function safeSubscription(x){
 try{const u=new URL(x.endpoint);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&x.endpoint.length<=1000&&(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||u.hostname.endsWith('.notify.windows.com'))&&/^[\w-]{20,30}$/.test(x.keys.auth)&&/^[\w-]{80,95}$/.test(x.keys.p256dh)}catch{return false}
}
const recent=new Map();
function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
export const server=createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
 const path=new URL(req.url,'http://localhost').pathname;
 try{
 if(req.method==='GET'&&path==='/config')return json(res,200,{configured,key:configured?env.VAPID_PUBLIC_KEY:null});
 if(req.method==='GET'&&assets[path]){
  const file=assets[path];res.writeHead(200,{'Content-Type':types[file.split('.').pop()],'Cache-Control':'no-cache'});
  const body=await readFile(new URL('./public/'+file,import.meta.url));
  return res.end(file==='index.html'?body.toString('utf8').replaceAll('{{PUBLIC_ORIGIN}}',origin):body);
 }
 if(req.method!=='POST'||path!=='/api')return json(res,404,{error:'Not found.'});
 if(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return json(res,403,{error:'Use the WhatUp app to connect.'});
 if(!configured)return json(res,503,{error:'The owner has not connected the chat backend yet.'});
 const ip=req.socket.remoteAddress,now=Date.now(),slot=recent.get(ip);
 if(recent.size>5000)for(const [k,v] of recent)if(now-v.at>60000)recent.delete(k);
 if(slot&&now-slot.at<60000){if(++slot.n>480)return json(res,429,{error:'Try again in a moment.'});}else recent.set(ip,{at:now,n:1});
 let b='';for await (const c of req){b+=c;if(Buffer.byteLength(b)>10000)return json(res,413,{error:'Request too large.'});}
 let data;try{data=JSON.parse(b)}catch{return json(res,400,{error:'Invalid request.'});}
 if(!actions.has(data.action)||typeof data.payload!=='object'||!data.payload)return json(res,400,{error:'Invalid request.'});
 if(data.action==='push'&&!safeSubscription(data.payload.sub))return json(res,400,{error:'This notification service is not supported.'});
 const upstream=await fetch(env.APPS_SCRIPT_URL,{method:'POST',body:JSON.stringify({...data,relay:env.WHATUP_RELAY_SECRET}),headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(20000)});
 const result=await upstream.json();
 if(!result.ok)return json(res,400,{error:result.error||'Could not complete the request.'});
 if(data.action==='send'){
  const subs=[...new Map((result.data?.subscriptions||[]).filter(safeSubscription).map(x=>[x.endpoint,x])).values()];
  const outcomes=await Promise.allSettled(subs.map(s=>webpush.sendNotification(s,JSON.stringify({title:'WhatUp',body:'You have a new message.'}),{TTL:120,urgency:'high',timeout:5000})));
  const missed=outcomes.filter(x=>x.status==='rejected').length;
  return json(res,200,{data:{saved:true,missed}});
 }
 return json(res,200,{data:result.data});
 }catch{return json(res,502,{error:'WhatUp could not reach its backend. Try again.'});}
});
if(!process.env.NODE_TEST_CONTEXT)server.listen(port,env.HOST||'127.0.0.1',()=>console.log('WhatUp at '+origin+(configured?'':' (setup not finished)')));
