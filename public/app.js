'use strict';
const $=id=>document.getElementById(id), KEY='whatup-device-v1';
const state={token:null,active:null,view:null,old:[],read:{},busy:false,configured:false,epoch:0,registration:null,notifyKey:null,mode:'boot',pending:null};
const bytes=n=>crypto.getRandomValues(new Uint8Array(n)), hex=n=>Array.from(bytes(n),x=>x.toString(16).padStart(2,'0')).join('');
const utf=new TextEncoder(),dec=new TextDecoder();
const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)), enc=s=>btoa(String.fromCharCode(...s));
async function key(pass,salt){const seed=await crypto.subtle.importKey('raw',utf.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function seal(token,pass){const salt=bytes(16),iv=bytes(12),k=await key(pass,salt);return JSON.stringify({salt:enc(salt),iv:enc(iv),blob:enc(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,utf.encode(token))))});}
async function unseal(data,pass){const x=JSON.parse(data),salt=unpack(x.salt),iv=unpack(x.iv);return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},await key(pass,salt),unpack(x.blob)));}
const inviteFromLink=()=>new URLSearchParams(location.hash.slice(1)).get('invite')||'';
function elem(tag,content,cls){const e=document.createElement(tag);if(content!=null)e.textContent=String(content);if(cls)e.className=cls;return e;}
function button(label,fn,cls){const b=elem('button',label,cls);b.type='button';b.onclick=fn;return b;}
let notice;
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(notice);notice=setTimeout(()=>{$('toast').hidden=true},3800);}
async function request(action,p={}){
 const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,payload:{...p,token:p.token||state.token}}),cache:'no-store'});
 const data=await res.json();if(!res.ok)throw Error(data.error||'Could not connect.');return data.data;
}
function notifyOkay(){return window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
function gate(mode,message=''){
 state.mode=mode;$('gate').hidden=false;$('app').hidden=true;$('gate-error').textContent=message;
 $('entry-form').hidden=!['join','unlock'].includes(mode);$('invite-label').hidden=mode!=='join';$('code').required=mode==='join';
 $('password').value='';$('password').autocomplete=mode==='unlock'?'current-password':'new-password';
 $('entry-button').textContent=mode==='unlock'?'Unlock':'Join WhatUp';
 $('permission').hidden=mode!=='permission';$('reset').hidden=mode!=='unlock';
 $('gate-copy').textContent={boot:'Starting WhatUp…',offline:'WhatUp is not connected to its private Sheet yet.',unsupported:'Use HTTPS and a browser that supports Web Push. On iPhone or iPad, add WhatUp to the Home Screen and open it there first.',permission:'Turn on notifications to open your chats. Alerts say “You have a new message” without showing the text.',unlock:'Enter this browser’s password to open your inbox.',join:'Open your invite link or paste the one-time code, then set a password for this browser.'}[mode]||'';
}
function resetState(){state.epoch++;state.token=null;state.active=null;state.view=null;state.old=[];state.read={};state.pending=null;state.busy=false;$('dialog').close();$('list').replaceChildren();$('messages').replaceChildren();$('body').value='';$('app').classList.remove('open');}
function lock(){resetState();gate(localStorage.getItem(KEY)?'unlock':'join');}
async function registerPush(){
 if(Notification.permission!=='granted')throw Error('Allow notifications first.');
 const reg=state.registration||await navigator.serviceWorker.ready;
 const raw=state.notifyKey.replace(/-/g,'+').replace(/_/g,'/');const appKey=unpack(raw.padEnd(Math.ceil(raw.length/4)*4,'='));
 let s=await reg.pushManager.getSubscription();
 if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:appKey});
 await request('push',{sub:s.toJSON()});
}
async function finish(){
 if(Notification.permission!=='granted'){gate('permission');return;}
 try{await registerPush();state.mode='app';$('gate').hidden=true;$('app').hidden=false;await refresh();}catch(e){gate('permission',e.message);}
}
$('entry-form').onsubmit=async e=>{
 e.preventDefault();$('entry-button').disabled=true;$('gate-error').textContent='';
 let mode=state.mode;
 try{
 const pass=$('password').value;
 if(pass.length<10)throw Error('Use at least 10 characters. A phrase is fine.');
 if(mode==='unlock'){
   try{state.token=await unseal(localStorage.getItem(KEY),pass);}catch{throw Error('That password didn’t unlock this browser.');}
 }else{
   const code=$('code').value.trim(),token=hex(32);
   const blob=await seal(token,pass);
   await request('join',{code,token});
   localStorage.setItem(KEY,blob);state.token=token;
   history.replaceState(null,'',location.pathname);
 }
 await finish();
 }catch(err){$('gate-error').textContent=err.message;}finally{$('entry-button').disabled=false;}
};
$('permission').onclick=async()=>{
 if(!state.token){lock();return;}
 $('permission').disabled=true;
 try{const permission=await Notification.requestPermission();
 if(permission!=='granted')throw Error('Notifications are blocked. Allow them in your browser or device settings, then try again.');
 await finish();
 }catch(e){$('gate-error').textContent=e.message;}finally{$('permission').disabled=false;}
};
$('reset').onclick=()=>{if(confirm('Remove the saved login on this browser? You’ll need a fresh invite.')){localStorage.removeItem(KEY);lock();}};
const initials=s=>String(s).trim().split(/\s+/).slice(0,2).map(x=>[...x][0]||'').join('').toUpperCase();
function display(s){return new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(s);}
function list(){
 const search=$('search').value.trim().toLowerCase(),q=(state.view?.chats||[]).filter(c=>c.name.toLowerCase().includes(search)||c.preview.toLowerCase().includes(search));
 const rows=q.map(c=>{const b=button('',()=>openChat(c.id),'row'+(c.id===state.active?' active':''));
 b.append(elem('span',initials(c.name),'avatar'));
 const info=elem('span',null,'summary');info.append(elem('span',c.name,'title'),elem('small',c.preview));b.append(info);
 if(c.unread)b.append(elem('span',c.unread,'badge'));return b;});
 $('list').replaceChildren(...(rows.length?rows:[elem('p',search?'No chats match.':'No chats yet. Tap + to start one.','hint')]));
}
function renderThread(){
 const c=state.view?.current,items=$('messages');
 if(!c||c.id!==state.active){
  $('chat-title').textContent='Select a chat';$('chat-meta').textContent='Your private pilot';$('thread-icon').textContent='↑';$('composer').hidden=true;
  const empty=elem('div',null,'empty');empty.append(elem('span','↑','mini-mark'),elem('h2','Say what’s up.'),elem('p','Start a new chat or pick one from your inbox.'));items.replaceChildren(empty);return;
 }
 $('chat-title').textContent=c.name;$('thread-icon').textContent=initials(c.name);$('chat-meta').textContent=c.kind==='group'?c.members+' members':'Direct chat';$('composer').hidden=false;
 const keep=items.scrollHeight-items.scrollTop-items.clientHeight<100;
 const merged=[...new Map([...state.old,...c.items].map(m=>[m.id,m])).values()].sort((a,b)=>a.id-b.id);
 const v=[];
 if(c.more&&!state.olderEnd)v.push(button('Load earlier messages',loadOlder,'load'));
 if(!merged.length){const n=elem('div',null,'empty');n.append(elem('h2','Say hi.'),elem('p','There are no messages yet.'));v.push(n);}
 for(const m of merged){
  const row=elem('div',null,'msg'+(m.own?' own':''));row.dataset.message=String(m.id);const bubble=elem('div',null,'bubble');
  if(!m.own&&c.kind==='group')bubble.append(elem('strong',m.sender));
  bubble.append(elem('p',m.body));const meta=elem('span',display(m.at),'meta');
  if(m.own){const ticks=elem('span',m.read?'✓✓':'✓','tick'+(m.read?' read':''));ticks.setAttribute('aria-label',m.read?'Read':'Sent');ticks.title=m.read?'Read':'Sent';meta.append(ticks);}
  bubble.append(meta);row.append(bubble);v.push(row);
 }
 items.replaceChildren(...v);if(keep||state.justOpened){items.scrollTop=items.scrollHeight;state.justOpened=false;}
}
async function refresh(){
 if(state.mode!=='app'||state.busy||!state.token||document.hidden)return;
 if(Notification.permission!=='granted'){gate('permission','Notifications are disabled.');return;}
 state.busy=true;const mine=state.epoch,id=state.active;
 try{
 const v=await request('sync',{chat:id});if(mine!==state.epoch||state.mode!=='app')return;
 if(state.active!==id){state.busy=false;return setTimeout(refresh,0);}
 state.view=v;list();renderThread();$('profile').textContent='@'+v.me.username;$('net').textContent='Connected';
 requestAnimationFrame(markVisible);
 }catch(e){if(state.epoch!==mine)return;$('net').textContent='Reconnecting';if(e.message.includes('expired')){lock();$('gate-error').textContent='Session expired. Ask for a fresh invite.';}else if(e.message.includes('Enable notifications'))gate('permission',e.message);}
 finally{if(state.epoch===mine)state.busy=false;}
}
let readTimeout=null;
function markVisible(){
 const c=state.view?.current,id=state.active,epoch=state.epoch;
 if(state.mode!=='app'||document.hidden||!id||c?.id!==id||Notification.permission!=='granted')return;
 const box=$('messages').getBoundingClientRect();
 const eligible=new Set(c.items.map(m=>m.id));let seen=0;
 for(const row of $('messages').querySelectorAll('[data-message]')){
  const n=Number(row.dataset.message),r=row.getBoundingClientRect();
  if(eligible.has(n)&&r.top<box.bottom-6&&r.bottom>box.top+6)seen=Math.max(seen,n);
 }
 if(seen>(state.read[id]||0)){
  state.read[id]=seen;
  request('read',{chat:id,through:seen}).catch(()=>{if(state.epoch===epoch&&state.read[id]===seen)delete state.read[id];});
 }
}
$('messages').addEventListener('scroll',()=>{clearTimeout(readTimeout);readTimeout=setTimeout(markVisible,240);},{passive:true});
function openChat(id){state.active=id;state.old=[];state.olderEnd=false;state.justOpened=true;state.pending=null;$('body').value='';$('app').classList.toggle('open',!!id);renderThread();refresh();}
async function loadOlder(){
 const c=state.view?.current,id=state.active;if(!c||id!==c.id)return;const before=state.old[0]?.id||c.items[0]?.id;if(!before)return;
 try{const v=await request('sync',{chat:id,before});if(id!==state.active)return;state.old=[...v.current.items,...state.old].sort((a,b)=>a.id-b.id);state.olderEnd=!v.current.more;renderThread();}catch(e){toast(e.message);}
}
$('back').onclick=()=>openChat(null);$('search').oninput=list;
$('composer').onsubmit=async e=>{
 e.preventDefault();const id=state.active,msg=$('body').value.trim(),epoch=state.epoch;
 if(!msg||!id||state.mode!=='app'||Notification.permission!=='granted'){refresh();return;}
 const previous=state.pending;
 const nonce=previous?.id===id&&previous?.msg===msg?previous.nonce:hex(16);
 state.pending={id,msg,nonce};$('send').disabled=true;
 try{const r=await request('send',{chat:id,body:msg,nonce});
 if(epoch===state.epoch&&state.active===id){if($('body').value.trim()===msg)$('body').value='';state.pending=null;state.justOpened=true;await refresh();}
 if(r.missed)toast('Sent. One or more notification deliveries could not be confirmed.');
 }catch(e){toast(e.message);}finally{$('send').disabled=false;}
};
$('body').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(min-width:691px)').matches){e.preventDefault();$('composer').requestSubmit();}};
function dialog(title,...parts){$('dialog-title').textContent=title;$('dialog-body').replaceChildren(...parts);if(!$('dialog').open)$('dialog').showModal();}
$('close').onclick=()=>$('dialog').close();
function field(label,input){const l=elem('label',label);l.append(input);return l;}
function input(name,placeholder){const i=elem('input');i.name=name;i.placeholder=placeholder;i.autocomplete='off';return i;}
function closeDialog(){$('dialog').close();}
$('new').onclick=()=>{
 const f=elem('form'),kind=elem('select');for(const [key,label] of [['dm','Direct chat'],['group','Group']]){const o=elem('option',label);o.value=key;kind.append(o);}
 const name=input('name','Weekend plans');name.maxLength=50;
 const filter=input('filter','Find by @username'),options=elem('div',null,'choices'),nl=field('Group name',name),selected=new Set();
 const draw=()=>{options.replaceChildren();const q=filter.value.toLowerCase().replace(/^@/,'');for(const p of state.view?.people||[]){
  if(!p.username.includes(q)&&!p.name.toLowerCase().includes(q))continue;
  const ix=elem('input');ix.type=kind.value==='dm'?'radio':'checkbox';ix.name='member';ix.value=p.id;ix.checked=selected.has(p.id);
  ix.onchange=()=>{if(kind.value==='dm')selected.clear();if(ix.checked)selected.add(p.id);else selected.delete(p.id);};
  const l=elem('label');l.append(ix,elem('span',p.name+' · @'+p.username));options.append(l);}
 if(!options.children.length)options.append(elem('p','No matching members.','muted'));};
 kind.onchange=()=>{nl.hidden=kind.value!=='group';name.required=!nl.hidden;selected.clear();draw();};
 filter.oninput=draw;f.append(field('Chat type',kind),nl,field('Member search',filter),options,elem('button','Create chat'));
 f.onsubmit=async e=>{e.preventDefault();try{const id=await request('chat',{kind:kind.value,name:name.value,members:[...selected]});closeDialog();openChat(id);}catch(e){toast(e.message);}};
 kind.onchange();dialog('New chat',f);
};
function showLink(code,label){
 const url=location.origin+'/#invite='+code, box=input('link','');box.className='sharefield';box.readOnly=true;box.value=url;box.onclick=()=>box.select();
 dialog(label,elem('p','Share this privately. The link can only be used once.','muted'),box,button('Copy link',async()=>{try{await navigator.clipboard.writeText(url);toast('Link copied.');}catch{box.select();toast('Link selected. Copy it from the field.');}}),elem('p','Invite code (paste into WhatUp if needed): '+code,'hint'));
}
$('settings').onclick=()=>{
 const d=elem('div',null,'actions'),me=state.view?.me;if(!me)return;
 d.append(elem('p',me.name+' · @'+me.username));
 d.append(button('Link another browser',async()=>{try{const code=hex(32);await request('link',{code});showLink(code,'Link expires in 10 minutes');}catch(e){toast(e.message);}}));
 if(me.admin){d.append(button('Invite a friend',()=>{const f=elem('form'),n=input('name','Display name'),u=input('user','@username');n.required=u.required=true;f.append(field('Display name',n),field('Username',u),elem('button','Create invite'));f.onsubmit=async e=>{e.preventDefault();try{const code=hex(32);await request('invite',{code,name:n.value,username:u.value});showLink(code,'Invite expires in 7 days');}catch(e){toast(e.message);}};dialog('Invite a friend',f);}),
 button('Reissue a member invite',()=>{const select=elem('select');for(const p of state.view.people){const o=elem('option','@'+p.username);o.value=p.id;select.append(o);}dialog('Reissue an invite',select,button('Create invite',async()=>{try{if(!select.value)throw Error('No member selected.');const code=hex(32);await request('invite',{code,person:select.value});showLink(code,'Invite expires in 7 days');}catch(e){toast(e.message);}}));}));}
 d.append(button('Lock browser',lock,'quiet'),button('Sign out this browser',async()=>{try{await request('signout');localStorage.removeItem(KEY);lock();}catch(e){toast(e.message);}},'quiet'));
 dialog('Account',d);
};
async function init(){
 gate('boot');$('code').value=inviteFromLink();
 try{
 const c=await (await fetch('/config',{cache:'no-store'})).json();if(!c.configured){gate('offline');return;}
 if(!notifyOkay()){gate('unsupported',inviteFromLink()?'Keep your invite link. Reopen the app from Home Screen to enter its code.':'');return;}
 await navigator.serviceWorker.register('/sw.js');
 state.registration=await navigator.serviceWorker.ready;state.notifyKey=c.key;
 navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='whatup-new-message')refresh();});
 gate(localStorage.getItem(KEY)?'unlock':'join');
 }catch{gate('offline','Could not start WhatUp. Reload to try again.');}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(refresh,7500);init();
