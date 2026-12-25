import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { fileURLToPath } from 'node:url';
import { makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, downloadMediaMessage, DisconnectReason } from '@whiskeysockets/baileys';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const DATA=path.join(ROOT,'data');
const INBOX=path.join(DATA,'inbox');
const AUTH=path.join(DATA,'auth_info');
fs.mkdirSync(INBOX,{recursive:true});
const PORT=Number(process.env.WA_ADAPTER_PORT||8765);
const TOKEN=process.env.WA_LOCAL_TOKEN||'';
const PHONE=(process.env.WA_PHONE||'').replace(/\D/g,'');
const MODE=(process.env.WA_PAIRING_MODE||'qr').toLowerCase();
const log=pino({level:process.env.LOG_LEVEL||'info'});
let sock=null, connected=false, messageSeq=1, updateSeq=1;
let updates=[], waiters=[], lastButtons=new Map(), sentKeys=new Map(), mediaFiles=new Map();

const jidFor=id=>`${String(id).replace(/\D/g,'')}@s.whatsapp.net`;
const idForJid=jid=>(String(jid||'').split('@')[0].split(':')[0].replace(/\D/g,''));
const htmlToText=s=>String(s||'')
 .replace(/<a\s+href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gis, '$2 ($1)')
 .replace(/<\/?(b|strong)>/gi,'*').replace(/<\/?(i|em)>/gi,'_')
 .replace(/<\/?(code|pre)>/gi,'```').replace(/<br\s*\/?>/gi,'\n')
 .replace(/<\/p>|<\/div>/gi,'\n').replace(/<[^>]+>/g,'')
 .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<')
 .replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'")
 .replace(/\n{3,}/g,'\n\n').trim();

function parseBody(req,buf){
 const ct=req.headers['content-type']||'';
 if(ct.includes('application/json')) return JSON.parse(buf.toString()||'{}');
 if(ct.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(buf.toString()));
 if(ct.includes('multipart/form-data')){
   const b=ct.match(/boundary=(?:"([^"]+)"|([^;]+))/)?.slice(1).find(Boolean);
   const out={}; if(!b)return out;
   const raw=buf.toString('latin1');
   for(const part of raw.split('--'+b)){
     const i=part.indexOf('\r\n\r\n'); if(i<0)continue;
     const head=part.slice(0,i), val=part.slice(i+4).replace(/\r\n$/,'');
     const name=head.match(/name="([^"]+)"/)?.[1]; if(!name)continue;
     const filename=head.match(/filename="([^"]*)"/)?.[1];
     if(filename!==undefined){
       const mime=head.match(/Content-Type:\s*([^\r\n]+)/i)?.[1]||'application/octet-stream';
       out[name]={filename,mime,buffer:Buffer.from(val,'latin1')};
     } else out[name]=val;
   }
   return out;
 }
 return {};
}
function ok(res,result={}){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,result}));}
function fail(res,description='Bad Request'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:false,description}));}
function pushUpdate(u){updates.push(u); if(updates.length>500)updates=updates.slice(-300); for(const w of waiters.splice(0))w();}
function nextUpdate(offset){const i=updates.findIndex(x=>x.update_id>=offset); if(i<0)return []; const a=updates.slice(i); updates=updates.filter(x=>x.update_id>=offset); return a;}
function menuText(markup){
 let keyboard=markup;
 if(typeof keyboard==='string'){try{keyboard=JSON.parse(keyboard)}catch{keyboard=null}}
 const rows=keyboard?.inline_keyboard||[];
 const opts=[];
 for(const row of rows)for(const b of row||[])if(b?.text){
   opts.push({text:String(b.text),data:b.callback_data,url:b.url});
 }
 return opts;
}
async function sendText(chat,text,markup){
 if(!sock||!connected)throw new Error('WhatsApp no está vinculado');
 const id=String(chat), opts=menuText(markup);
 let body=htmlToText(text);
 if(opts.length){
   const display=opts.map((b,i)=>`${i+1}. ${b.text}${b.url?'\n   '+b.url:''}`).join('\n');
   body += (body?'\n\n':'')+'━━━━━━━━━━━━━━\n'+display+'\n\nResponde con el número de la opción.';
   lastButtons.set(id,opts);
 }
 const sent=await sock.sendMessage(jidFor(id),{text:body});
 const mid=messageSeq++;
 sentKeys.set(`${id}:${mid}`,sent.key);
 return {message_id:mid,chat:{id:Number(id)||id,type:'private'},date:Math.floor(Date.now()/1000),text:body};
}
async function sendDoc(chat,file,caption=''){
 if(!sock||!connected)throw new Error('WhatsApp no está vinculado');
 const id=String(chat), buf=file.buffer||fs.readFileSync(file.path);
 const sent=await sock.sendMessage(jidFor(id),{document:buf,mimetype:file.mime||'application/octet-stream',fileName:file.filename||'archivo.bin',caption:htmlToText(caption)});
 const mid=messageSeq++; sentKeys.set(`${id}:${mid}`,sent.key);
 return {message_id:mid,chat:{id:Number(id)||id,type:'private'},date:Math.floor(Date.now()/1000)};
}
async function handleMessage(m){
 if(!m.message||m.key?.fromMe||m.key?.remoteJid==='status@broadcast')return;
 const jid=m.key.remoteJid;
 if(!jid?.endsWith('@s.whatsapp.net'))return; // El motor de usuarios opera por número individual.
 const phone=idForJid(jid); if(!phone)return;
 const msg=m.message;
 let text=msg.conversation||msg.extendedTextMessage?.text||msg.buttonsResponseMessage?.selectedDisplayText||msg.listResponseMessage?.title||'';
 const interactiveId=msg.buttonsResponseMessage?.selectedButtonId||msg.listResponseMessage?.singleSelectReply?.selectedRowId;
 const base={message_id:messageSeq++,chat:{id:Number(phone),type:'private'},from:{id:Number(phone),is_bot:false,first_name:m.pushName||phone},date:Math.floor(Date.now()/1000)};
 if(interactiveId){
   const buttons=lastButtons.get(phone)||[];
   const chosen=buttons.find(x=>x.data===interactiveId);
   if(chosen) text=chosen.text;
 }
 if(!interactiveId && /^\s*\d{1,2}\s*$/.test(text)){
   const buttons=lastButtons.get(phone)||[], n=Number(text.trim());
   const chosen=buttons[n-1];
   if(chosen?.data){
     const update={update_id:updateSeq++,callback_query:{id:crypto.randomUUID(),from:base.from,message:base,data:String(chosen.data)}};
     pushUpdate(update); return;
   }
 }
 if(msg.documentMessage){
   try{
     const buffer=await downloadMediaMessage(m,'buffer',{}, {logger:log,reuploadRequest:sock.updateMediaMessage});
     const fileId=crypto.randomUUID(), filename=msg.documentMessage.fileName||'documento.bin';
     const fp=path.join(INBOX,fileId);
     fs.writeFileSync(fp,buffer); mediaFiles.set(fileId,{path:fp,filename,mime:msg.documentMessage.mimetype||'application/octet-stream'});
     base.document={file_id:fileId,file_name:filename,mime_type:msg.documentMessage.mimetype||'application/octet-stream',file_size:buffer.length};
   }catch(e){log.error({err:e},'No se pudo descargar documento');}
 }
 if(!text && !base.document)return;
 base.text=text;
 pushUpdate({update_id:updateSeq++,message:base});
}

async function startWhatsApp(){
 const {state,saveCreds}=await useMultiFileAuthState(AUTH);
 let version; try{version=(await fetchLatestBaileysVersion()).version}catch{}
 sock=makeWASocket({version,auth:state,logger:log,printQRInTerminal:false,browser:['KevinTech','Chrome','1.0.0'],markOnlineOnConnect:false,syncFullHistory:false});
 sock.ev.on('creds.update',saveCreds);
 sock.ev.on('messages.upsert',async ({messages})=>{for(const m of messages)await handleMessage(m)});
 sock.ev.on('connection.update',async u=>{
   if(u.qr && MODE==='qr'){console.log('\nESCANEA ESTE QR DESDE WHATSAPP > DISPOSITIVOS VINCULADOS:\n');qrcode.generate(u.qr,{small:true});}
   if(u.connection==='open'){connected=true;console.log('WHATSAPP CONECTADO Y LISTO.');}
   if(u.connection==='close'){
     connected=false;
     const code=u.lastDisconnect?.error?.output?.statusCode;
     console.log('WhatsApp desconectado. Código:',code);
     if(code!==DisconnectReason.loggedOut)setTimeout(startWhatsApp,4000);
     else console.log('Sesión cerrada desde WhatsApp. Elimina data/auth_info y vuelve a vincular.');
   }
 });
 if(MODE==='code' && PHONE && !state.creds.registered){
   setTimeout(async()=>{try{const code=await sock.requestPairingCode(PHONE);console.log('\nCÓDIGO DE VINCULACIÓN WHATSAPP: '+code+'\nWhatsApp > Dispositivos vinculados > Vincular con número de teléfono.\n');}catch(e){log.error({err:e},'No se pudo generar el código de vinculación');}},3500);
 }
}

const server=http.createServer(async(req,res)=>{
 try{
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.pathname.startsWith('/file/bot')){
     const fileId=decodeURIComponent(url.pathname.split('/').pop());
     const f=mediaFiles.get(fileId); if(!f||!fs.existsSync(f.path)){res.writeHead(404);return res.end('Not found')}
     res.writeHead(200,{'content-type':f.mime});return fs.createReadStream(f.path).pipe(res);
   }
   if(!url.pathname.startsWith('/bot')){res.writeHead(404);return res.end('Not found')}
   if(TOKEN && !url.pathname.startsWith('/bot'+TOKEN+'/')){res.writeHead(403);return res.end('Forbidden')}
   const method=url.pathname.split('/').pop();
   const chunks=[];for await(const c of req)chunks.push(c);
   const buf=Buffer.concat(chunks);const body=parseBody(req,buf);
   switch(method){
     case 'getMe': return ok(res,{id:1,is_bot:true,first_name:'KevinTech WhatsApp',username:'kevintech_whatsapp'});
     case 'deleteWebhook': return ok(res,true);
     case 'getUpdates': {
       const offset=Number(body.offset||0), timeout=Math.min(25,Number(body.timeout||0));
       let result=nextUpdate(offset);
       if(!result.length && timeout>0){await new Promise(resolve=>{const t=setTimeout(resolve,timeout*1000);waiters.push(()=>{clearTimeout(t);resolve()})});result=nextUpdate(offset);}
       return ok(res,result);
     }
     case 'sendMessage': {
       const r=await sendText(body.chat_id,body.text,body.reply_markup);return ok(res,r);
     }
     case 'editMessageText': {
       const r=await sendText(body.chat_id,body.text,body.reply_markup);return ok(res,r);
     }
     case 'deleteMessage': return ok(res,true);
     case 'answerCallbackQuery': return ok(res,true);
     case 'getFile': {
       const f=mediaFiles.get(String(body.file_id)); if(!f)return fail(res,'File not found');
       return ok(res,{file_id:body.file_id,file_path:String(body.file_id),file_size:fs.statSync(f.path).size});
     }
     case 'sendDocument': {
       const f=body.document; if(!f)return fail(res,'Missing document');
       const r=await sendDoc(body.chat_id,f,body.caption||'');return ok(res,r);
     }
     default:return fail(res,'Unsupported method: '+method);
   }
 }catch(e){log.error({err:e},'API request failed');return fail(res,e.message||'Internal error')}
});
server.listen(PORT,'127.0.0.1',()=>console.log(`WhatsApp adapter API escuchando en 127.0.0.1:${PORT}`));
startWhatsApp().catch(e=>{log.error({err:e},'No se pudo iniciar WhatsApp');process.exit(1)});
