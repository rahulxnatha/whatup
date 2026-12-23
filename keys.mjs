import webpush from "web-push";
import {randomBytes} from "node:crypto";
const k=webpush.generateVAPIDKeys();
console.log('APPS_SCRIPT_URL=\nPUBLIC_ORIGIN=http://localhost:8787\nHOST=127.0.0.1\nPORT=8787\nVAPID_SUBJECT=mailto:YOUR_EMAIL\nVAPID_PUBLIC_KEY='+k.publicKey+'\nVAPID_PRIVATE_KEY='+k.privateKey+'\nWHATUP_RELAY_SECRET='+randomBytes(32).toString('hex'));
