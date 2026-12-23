self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push', e=>e.waitUntil((async()=>{
 let msg={};try{msg=e.data.json()}catch{}
 const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 for(const w of windows)w.postMessage({type:'whatup-new-message'});
 await self.registration.showNotification('WhatUp',{body:msg.body||'You have a new message.',icon:'/icon.png',badge:'/icon.png',tag:'whatup-inbox'});
})()));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const ws=await self.clients.matchAll({type:'window',includeUncontrolled:true});if(ws.length){await ws[0].focus();ws[0].postMessage({type:'whatup-new-message'});}else await self.clients.openWindow('/');})());});
