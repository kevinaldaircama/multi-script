'use strict';
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const P = require('pino');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const AUTH = path.join(__dirname, 'auth_info_baileys');
const clean = s => String(s || '').replace(/\D/g, '');

(async () => {
  const number = clean(process.argv[2]);
  if (!number || number.length < 8 || number.length > 15) {
    console.error('Uso: npm run link -- 51987654321');
    process.exit(2);
  }
  fs.mkdirSync(AUTH, { recursive: true, mode: 0o700 });
  const { state, saveCreds } = await useMultiFileAuthState(AUTH);
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ auth: state, version, logger: P({ level: 'silent' }), printQRInTerminal: false, browser: ['KevinTech Multi-Script', 'Chrome', '1.0.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('\nEscanea este QR desde WhatsApp > Dispositivos vinculados > Vincular dispositivo:\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      console.log('\n✅ WhatsApp vinculado correctamente. La sesión quedó guardada en:', AUTH);
      setTimeout(() => process.exit(0), 1200);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.error('Conexión cerrada. Código:', code || 'desconocido');
      if (code === DisconnectReason.loggedOut) console.error('La sesión fue cerrada desde WhatsApp. Borra auth_info_baileys y vuelve a vincular.');
      process.exit(code === DisconnectReason.loggedOut ? 3 : 1);
    }
  });
  if (!state.creds.registered) {
    await new Promise(r => setTimeout(r, 1800));
    try {
      const code = await sock.requestPairingCode(number);
      console.log('\n🔐 CÓDIGO DE VINCULACIÓN:', code);
      console.log('En WhatsApp: Dispositivos vinculados > Vincular dispositivo > Vincular con número de teléfono.');
      console.log('Introduce el código mostrado. No compartas este código con nadie.\n');
    } catch (e) {
      console.error('No se pudo generar el código:', e.message || e);
      process.exit(1);
    }
  } else {
    console.log('Ya existe una sesión vinculada. Comprobando conexión...');
  }
  setTimeout(() => { console.error('Tiempo de vinculación agotado. Ejecuta nuevamente whatsapp/install.sh.'); process.exit(1); }, 180000).unref();
})();
