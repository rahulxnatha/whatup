import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {safeSubscription,server} from '../server.mjs';
const code=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
function mock(){
 const data={},props={};const range=(rows,r,c=1,rs=1,cs=1)=>({
 getValues:()=>rows.slice(r-1,r-1+rs).map(x=>x.slice(c-1,c-1+cs)),
 setValues(x){x.forEach((v,i)=>{rows[r-1+i]=[...v]})},
 getValue:()=>rows[r-1]?.[c-1],setValue(v){rows[r-1][c-1]=v}
 });
 const db={getId:()=> 'dummy-sheet',getSheetByName(n){return {getLastRow:()=>data[n].length,getRange:(...a)=>range(data[n],...a),appendRow:x=>data[n].push([...x]),setFrozenRows(){}}}};
 const context=vm.createContext({Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,v)=>createHash(a).update(v).digest(),base64EncodeWebSafe:v=>Buffer.from(v).toString('base64url'),getUuid:randomUUID},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{openById:()=>db,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})}});
 vm.runInContext(code,context);
 const get=k=>vm.runInContext(k,context),call=(a,p)=>get('whatUp_')(a,p);
 for(const [k,v] of Object.entries(get('SCHEMA')))data[k]=[Array.from(v)];
 props.WHATUP_SHEET='dummy-sheet';
 for(const [id,name,role,enabled,username] of [['a','A','admin',true,'alice'],['b','B','member',true,'ben'],['c','C','member',true,'chris']])data.People.push([id,JSON.stringify(name),role,enabled,username]);
 let seq=0;
 const make=()=>randomBytes(32).toString('hex');
 const use=(id)=>{const invite=make(),token=make();data.Tickets.push([get('hash_')(invite),id,Date.now()+360000,false]);call('join',{code:invite,token});call('push',{token,sub:sub()});return {token,invite};};
 const sub=()=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+(++seq),keys:{auth:'a'.repeat(22),p256dh:'b'.repeat(87)}});
 const a=use('a'),b=use('b'),c=use('c');
 return {data,call,a:a.token,b:b.token,c:c.token,make,aInvite:a.invite,sub};
}
const clean=x=>JSON.parse(JSON.stringify(x));
test('direct chat, receipts and safe stored text',()=>{
 const {call,a,b,c,data}=mock();
 const chat=call('chat',{token:a,kind:'dm',members:['b']});
 assert.equal(call('chat',{token:b,kind:'dm',members:['a']}),chat);
 const req={token:a,chat,body:'= a normal text message',nonce:'a'.repeat(32)};
 assert.equal(call('send',req).subscriptions.length,1);
 call('send',req);
 assert.equal(data.Messages.length,2);
 assert.equal(call('sync',{token:c,chat}).current,null);
 assert.throws(()=>call('send',{...req,token:c}),/not found/);
 assert.equal(call('sync',{token:a,chat}).current.items[0].read,false);
 const msg=call('sync',{token:b,chat}).current.items[0];
 assert.equal(msg.body,'= a normal text message');
 assert.ok(data.Messages[1][4].startsWith('"'));
 call('read',{token:b,chat,through:msg.id});
 assert.equal(call('sync',{token:a,chat}).current.items[0].read,true);
});
test('group ticks wait for all readers, linked browser recovers full inbox',()=>{
 const {call,a,b,c,make,sub}=mock();
 const group=call('chat',{token:a,kind:'group',name:'Weekend',members:['b','c']});
 const direct=call('chat',{token:a,kind:'dm',members:['b']});
 assert.equal(call('send',{token:a,chat:group,body:'See you on Saturday',nonce:'b'.repeat(32)}).subscriptions.length,2);
 const item=call('sync',{token:b,chat:group}).current.items[0];
 call('read',{token:b,chat:group,through:item.id});
 assert.equal(call('sync',{token:a,chat:group}).current.items[0].read,false);
 call('read',{token:c,chat:group,through:item.id});
 assert.equal(call('sync',{token:a,chat:group}).current.items[0].read,true);
 const code=make(),token=make();
 call('link',{token:b,code});
 call('join',{code,token});
 assert.throws(()=>call('join',{code,token:make()}),/used or expired/);
 assert.throws(()=>call('sync',{token}),/Enable notifications/);
 call('push',{token,sub:sub()});
 assert.deepEqual(clean(call('sync',{token}).chats.map(x=>x.id)).sort(),[group,direct].sort());
 assert.equal(call('sync',{token,chat:group}).current.items[0].body,'See you on Saturday');
 call('signout',{token});assert.throws(()=>call('sync',{token}),/expired/);
});
test('admin invites enforce unique usernames',()=>{
 const {call,a,b,make,sub}=mock();
 assert.throws(()=>call('invite',{token:b,code:make(),name:'Dan',username:'dan'}),/Only the owner/);
 assert.throws(()=>call('invite',{token:a,code:make(),name:'Dan',username:'Alice'}),/taken/);
 const code=make(),token=make();
 call('invite',{token:a,code,name:'Dan',username:'Dan'});
 call('join',{code,token});call('push',{token,sub:sub()});
 assert.equal(call('sync',{token}).me.username,'dan');
});
test('server delivers the app shell and only accepts browser push services',async()=>{
 const x={keys:{auth:'a'.repeat(22),p256dh:'b'.repeat(87)}};
 assert.equal(safeSubscription({...x,endpoint:'https://fcm.googleapis.com/fcm/send/example'}),true);
 assert.equal(safeSubscription({...x,endpoint:'https://web.push.apple.com/QIk'}),true);
 assert.equal(safeSubscription({...x,endpoint:'https://127.0.0.1/foo'}),false);
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 try{
  let root='http://127.0.0.1:'+server.address().port;
  const r=await fetch(root);assert.equal(r.status,200);const html=await r.text();assert.match(html,/WhatUp/);assert.match(html,/property="og:image" content="http:\/\/localhost:8787\/cover.jpg"/);assert.equal((await fetch(root+'/cover.jpg')).headers.get('Content-Type'),'image/jpeg');
  assert.equal((await fetch(root+'/sw.js')).status,200);
  assert.equal((await fetch(root+'/manifest.webmanifest')).status,200);
  assert.equal((await (await fetch(root+'/config')).json()).configured,false);
 }finally{await new Promise(done=>server.close(done));}
});
