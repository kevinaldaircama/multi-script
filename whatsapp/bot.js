'use strict';
require('dotenv').config({ path: __dirname + '/.env' });
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const P = require('pino');
const fs = require('fs');
const path = require('path');
const AUTH = path.join(__dirname, 'auth_info_baileys');
const LOG = path.join(__dirname, 'logs');
fs.mkdirSync(LOG, { recursive: true, mode: 0o700 });
const log = (s) => { try { fs.appendFileSync(path.join(LOG, 'whatsapp.log'), new Date().toISOString() + ' ' + s + '\n', { mode: 0o600 }); } catch (_) {} };
const owner = String(process.env.OWNER_WA_NUMBER || '').replace(/\D/g, '');
const botName = process.env.BOT_NAME || 'KevinTech Multi-Script';
const menu = `🤖 *${botName} — WHATSAPP*\n\nConexión WhatsApp activa.\n\nComandos disponibles:\n• menu — mostrar este menú\n• ayuda — información\n• estado — estado del conector\n\nℹ️ Este paquete instala el conector y la sesión persistente. Las funciones administrativas completas del bot Telegram todavía requieren adaptar sus menús, botones y flujos al formato de WhatsApp.`;
(async () => {
  if (!fs.existsSync(path.join(AUTH, 'creds.json'))) {
    console.error('No hay sesión de WhatsApp. Ejecuta: bash install.sh'); process.exit(2);
  }
  const { state, saveCreds } = await useMultiFileAuthState(AUTH);
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ auth: state, version, logger: P({ level: 'silent' }), printQRInTerminal: false, browser: ['KevinTech Multi-Script', 'Chrome', '1.0.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') log('WhatsApp conectado');
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      log('Conexión cerrada: ' + (code || 'desconocido'));
      if (code !== DisconnectReason.loggedOut) setTimeout(() => process.exit(1), 1500);
      else log('Sesión cerrada desde WhatsApp; requiere volver a vincular');
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try {
        if (!m.message || m.key.fromMe || m.key.remoteJid === 'status@broadcast') continue;
        const jid = m.key.remoteJid;
        if (jid.endsWith('@g.us')) continue;
        const text = (m.message.conversation || m.message.extendedTextMessage?.text || '').trim();
        if (!text) continue;
        const cmd = text.toLowerCase().split(/\s+/)[0].replace(/^\//, '');
        if (['menu', 'start', 'inicio', 'ayuda', 'help'].includes(cmd)) await sock.sendMessage(jid, { text: menu });
        else if (['estado', 'status'].includes(cmd)) await sock.sendMessage(jid, { text: '🟢 Conector WhatsApp en línea. Servicio persistente de KevinTech.' });
        else if (owner && jid.replace(/\D/g, '').startsWith(owner) && cmd === 'reiniciar') await sock.sendMessage(jid, { text: 'Para reiniciar: systemctl restart kevintech-whatsapp.' });
        else await sock.sendMessage(jid, { text: 'No reconozco ese comando. Escribe *menu* para ver las opciones.' });
        log('Mensaje procesado desde ' + jid);
      } catch (e) { log('Error procesando mensaje: ' + (e.message || e)); }
    }
  });
  log('Proceso iniciado');
})();
