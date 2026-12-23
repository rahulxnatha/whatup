const SCHEMA={People:['id','name','role','enabled','username'],Tickets:['hash','person','expires','used'],Sessions:['hash','person','expires','revoked'],Chats:['id','name','members','kind'],Messages:['chat','sender','nonce','time','body'],Reads:['chat','person','through'],Push:['sessionHash','person','subscription']};
const PROP='WHATUP_SHEET'; const WEEK=604800000;
function onOpen(){ SpreadsheetApp.getUi().createMenu('WhatUp').addItem('Set up private chat','setupWhatUp').addToUi(); }
function setupWhatUp(){
 const db=SpreadsheetApp.getActiveSpreadsheet();
 if(!db)throw Error('Run setup from a new, blank spreadsheet.');
 const ui=SpreadsheetApp.getUi();
 if(PropertiesService.getScriptProperties().getProperty(PROP))return ui.alert('WhatUp is already set up.');
 if(db.getSheets().length!==1||db.getSheets()[0].getLastRow()!==0)throw Error('Use a new, blank spreadsheet. Do not use your Split spreadsheet.');
 const answer=ui.prompt('Set up WhatUp','Enter your display name:',ui.ButtonSet.OK_CANCEL);
 if(answer.getSelectedButton()!==ui.Button.OK)return;
 const name=text_(answer.getResponseText(),40);
 const handle=ui.prompt('Your username','Use 3–24 letters, numbers, or underscores:',ui.ButtonSet.OK_CANCEL);
 if(handle.getSelectedButton()!==ui.Button.OK)return;
 const username=username_(handle.getResponseText());
 let code='';
 lock_(()=>{
 if(PropertiesService.getScriptProperties().getProperty(PROP))throw Error('Already set up.');
 Object.keys(SCHEMA).forEach(k=>{const sh=db.insertSheet(k);sh.getRange(1,1,1,SCHEMA[k].length).setValues([SCHEMA[k]]);sh.setFrozenRows(1);});
 const id=Utilities.getUuid();code=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'');
 add_(db,'People',[id,pack_(name),'admin',true,username]);add_(db,'Tickets',[hash_(code),id,Date.now()+WEEK,false]);
 PropertiesService.getScriptProperties().setProperty(PROP,db.getId());});
 ui.alert('Your one-time owner code',code,ui.ButtonSet.OK);
}
function doGet(){return ContentService.createTextOutput('WhatUp backend');}
function doPost(e){
 const json=x=>ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
 try{
 const raw=e&&e.postData&&e.postData.contents;
 if(!raw||raw.length>12000)return json({ok:false,error:'Invalid request.'});
 const p=JSON.parse(raw),secret=PropertiesService.getScriptProperties().getProperty('WHATUP_RELAY_SECRET');
 if(!secret||!equal_(p.relay,secret))return json({ok:false,error:'Relay not authorized.'});
 return json({ok:true,data:whatUp_(p.action,p.payload)});
 }catch(err){const m=String(err.message||'');return json({ok:false,error:m.length<160&&!/exception|permission|access denied|authorization|spreadsheet/i.test(m)?m:'WhatUp is unavailable; ask the owner to check setup.'});}
}
function equal_(a,b){if(typeof a!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function username_(v){const s=String(v||'').trim().replace(/^@/,'').toLowerCase();if(!/^[a-z0-9_]{3,24}$/.test(s))throw Error('Use 3–24 letters, numbers, or underscores.');return s;}
function whatUp_(action,p){
 p=p||{};const id=PropertiesService.getScriptProperties().getProperty(PROP);
 if(!id)throw Error('The owner has not set up WhatUp yet.');
 const db=SpreadsheetApp.openById(id);
 if(action==='join')return lock_(()=>join_(db,p));
 const who=auth_(db,p.token);
 if(action==='push')return lock_(()=>push_(db,who,p));
 if(action==='link')return lock_(()=>link_(db,who,p));
 if(action!=='signout'&&!all_(db,'Push').some(x=>x.v[0]===who.hash))throw Error('Enable notifications to use WhatUp.');
 if(action==='sync')return sync_(db,who,p);
 if(action==='read')return lock_(()=>read_(db,who,p));
 if(action==='send')return lock_(()=>send_(db,who,p));
 if(action==='chat')return lock_(()=>chat_(db,who,p));
 if(action==='invite')return lock_(()=>invite_(db,who,p));
 if(action==='signout'){db.getSheetByName('Sessions').getRange(who.session,4).setValue(true);return true;}
 throw Error('Unknown action.');
}
function hash_(v){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,v,Utilities.Charset.UTF_8));}
function code_(v){if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw Error('Invalid or expired code.');return v;}
function text_(v,n){if(typeof v!=='string'||!v.trim()||v.trim().length>n)throw Error('Enter 1–'+n+' characters.');return v.trim();}
function pack_(v){return JSON.stringify(v);}
function val_(v){return JSON.parse(v);}
function all_(db,k){const s=db.getSheetByName(k),n=s.getLastRow();return n<2?[]:s.getRange(2,1,n-1,SCHEMA[k].length).getValues().map((v,i)=>({row:i+2,v}));}
function add_(db,k,v){const s=db.getSheetByName(k);s.appendRow(v);return s.getLastRow();}
function lock_(f){const l=LockService.getScriptLock();l.waitLock(8000);try {const result=f();SpreadsheetApp.flush();return result;}finally{l.releaseLock();}}
function auth_(db,key){
 const now=Date.now(),h=hash_(code_(key));
 const s=all_(db,'Sessions').find(x=>x.v[0]===h&&+x.v[2]>now&&x.v[3]!==true);
 const user=s&&all_(db,'People').find(x=>x.v[0]===s.v[1]&&x.v[3]===true);
 if(!user)throw Error('Session expired. Use a fresh invite.');
 return {id:user.v[0],name:val_(user.v[1]),admin:user.v[2]==='admin',session:s.row,hash:h,username:user.v[4]};
}
function join_(db,p){
 const now=Date.now(),h=hash_(code_(p.code)),sessionHash=hash_(code_(p.token));
 if(h===sessionHash)throw Error('Invalid session.');
 const t=all_(db,'Tickets').find(x=>x.v[0]===h&&!x.v[3]&&+x.v[2]>now);
 if(!t||!all_(db,'People').some(x=>x.v[0]===t.v[1]&&x.v[3]===true))throw Error('Invite used or expired; ask for a new one.');
 add_(db,'Sessions',[sessionHash,t.v[1],now+WEEK*8,false]);db.getSheetByName('Tickets').getRange(t.row,4).setValue(true);return true;
}
function invite_(db,who,p){
 if(!who.admin)throw Error('Only the owner can invite.');
 const h=hash_(code_(p.code)),users=all_(db,'People');
 let id;
 if(p.person){if(!users.some(x=>x.v[0]===p.person&&x.v[3]===true))throw Error('Member not found.');id=p.person;}
 else {const username=username_(p.username);if(users.some(x=>x.v[4]===username))throw Error('That username is taken.');if(users.length>=24)throw Error('This pilot supports up to 24 members.');id=Utilities.getUuid();add_(db,'People',[id,pack_(text_(p.name,40)),'member',true,username]);}
 add_(db,'Tickets',[h,id,Date.now()+WEEK,false]);return true;
}
function memberChat_(db,who,id){const c=all_(db,'Chats').find(x=>x.v[0]===id&&val_(x.v[2]).includes(who.id));if(!c)throw Error('Chat not found.');return c;}
function chat_(db,who,p){
 const u=all_(db,'People').map(x=>x.v).filter(v=>v[3]===true);
 const ids=Array.isArray(p.members)?[...new Set(p.members.filter(id=>u.some(v=>v[0]===id)&&id!==who.id))]:[];
 const group=p.kind==='group';if(!ids.length||(!group&&ids.length!==1))throw Error('Choose who to chat with.');
 ids.push(who.id);ids.sort();
 if(!group){const c=all_(db,'Chats').find(x=>x.v[3]==='dm'&&x.v[2]===pack_(ids));if(c)return c.v[0];}
 const id=Utilities.getUuid();add_(db,'Chats',[id,pack_(group?text_(p.name,50):''),pack_(ids),group?'group':'dm']);return id;
}
function read_(db,who,p){
 memberChat_(db,who,p.chat);const n=Number(p.through),s=db.getSheetByName('Messages');
 if(!Number.isInteger(n)||n<2||n>s.getLastRow()||s.getRange(n,1).getValue()!==p.chat)throw Error('Invalid read position.');
 const prior=all_(db,'Reads').find(x=>x.v[0]===p.chat&&x.v[1]===who.id);
 if(!prior)add_(db,'Reads',[p.chat,who.id,n]);else if(+prior.v[2]<n)db.getSheetByName('Reads').getRange(prior.row,3).setValue(n);
 return true;
}
function send_(db,who,p){
 memberChat_(db,who,p.chat);
 if(typeof p.nonce!=='string'||!/^[a-f0-9]{32}$/.test(p.nonce))throw Error('Invalid message ID.');
 const msg=text_(p.body,2000),rows=all_(db,'Messages');
 if(rows.some(x=>x.v[0]===p.chat&&x.v[1]===who.id&&x.v[2]===p.nonce))return true;
 const last=[...rows].reverse().find(x=>x.v[1]===who.id);if(last&&Date.now()-Number(last.v[3])<600)throw Error('Wait a moment before sending again.');
 if(rows.length>=10000)throw Error('The pilot message limit has been reached.');
 add_(db,'Messages',[p.chat,who.id,p.nonce,Date.now(),pack_(msg)]);
 const other=val_(memberChat_(db,who,p.chat).v[2]).filter(x=>x!==who.id);
 const active=new Set(all_(db,'Sessions').filter(x=>x.v[3]!==true&&+x.v[2]>Date.now()).map(x=>x.v[0]));
 return {subscriptions:all_(db,'Push').filter(x=>other.includes(x.v[1])&&active.has(x.v[0])).map(x=>val_(x.v[2]))};
}
function sync_(db,who,p){
 const people=all_(db,'People').map(x=>({id:x.v[0],name:val_(x.v[1]),active:x.v[3]===true,username:x.v[4]}));
 const names=Object.fromEntries(people.map(x=>[x.id,x.name]));
 const chats=all_(db,'Chats').filter(x=>val_(x.v[2]).includes(who.id));
 const messages=all_(db,'Messages'),receipts=all_(db,'Reads');
 const idx=new Map(receipts.map(x=>[x.v[0]+':'+x.v[1],Number(x.v[2])]));
 let current=null;
 const rows=chats.map(x=>{
  const [id,label,members,kind]=x.v,others=val_(members).filter(u=>u!==who.id),name=kind==='group'?val_(label):(names[others[0]]||'Member');
  const ms=messages.filter(m=>m.v[0]===id),last=ms[ms.length-1];
  const myRead=idx.get(id+':'+who.id)||0;
  if(id===p.chat){
    const before=Number(p.before)||Infinity;
    const visible=ms.filter(m=>m.row<before);
    current={id,name,kind,members:others.length+1,more:visible.length>75,items:visible.slice(-75).map(m=>({id:m.row,own:m.v[1]===who.id,sender:names[m.v[1]]||'Member',at:+m.v[3],body:val_(m.v[4]),read:m.v[1]===who.id&&others.every(v=>(idx.get(id+':'+v)||0)>=m.row)}))};
  }
  return {id,name,kind,preview:last?val_(last.v[4]).slice(0,120):'No messages yet',at:last?Number(last.v[3]):0,unread:ms.filter(m=>m.row>myRead&&m.v[1]!==who.id).length};
 }).sort((a,b)=>b.at-a.at||a.name.localeCompare(b.name));
 return {me:{id:who.id,name:who.name,admin:who.admin,username:who.username},people:people.filter(x=>x.id!==who.id&&x.active).map(x=>({id:x.id,name:x.name,username:x.username})),chats:rows,current};
}

function push_(db,who,p){
 if(!p.sub||typeof p.sub.endpoint!=='string'||p.sub.endpoint.length>1000||!p.sub.keys||typeof p.sub.keys.auth!=='string'||typeof p.sub.keys.p256dh!=='string')throw Error('Invalid notification registration.');
 const prior=all_(db,'Push').find(x=>x.v[0]===who.hash),sub=pack_(p.sub);
 if(prior){if(prior.v[2]!==sub)db.getSheetByName('Push').getRange(prior.row,3).setValue(sub);}
 else add_(db,'Push',[who.hash,who.id,sub]);
 return true;
}
function link_(db,who,p){const now=Date.now();if(!all_(db,'Push').some(x=>x.v[0]===who.hash))throw Error('Enable notifications first.');add_(db,'Tickets',[hash_(code_(p.code)),who.id,now+600000,false]);return true;}
