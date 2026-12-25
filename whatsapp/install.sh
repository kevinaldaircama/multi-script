#!/usr/bin/env bash
set -Eeuo pipefail
BASE=/etc/kevintech/whatsapp
SERVICE=kevintech-whatsapp.service
C='\033[1;96m'; G='\033[1;92m'; Y='\033[1;93m'; R='\033[1;91m'; X='\033[0m'
[[ $EUID -eq 0 ]] || { echo -e "${R}Ejecuta como root: sudo bash install.sh${X}"; exit 1; }
mkdir -p "$BASE"
SRC="$(cd "$(dirname "$0")" && pwd)"
if [[ "$SRC" != "$BASE" ]]; then cp -a "$SRC/." "$BASE/"; fi
chmod 700 "$BASE"
if ! command -v node >/dev/null 2>&1 || [[ $(node -p 'Number(process.versions.node.split(".")[0])') -lt 18 ]]; then
  echo -e "${Y}Instalando Node.js 20...${X}"
  apt-get update -y
  apt-get install -y ca-certificates curl
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
cd "$BASE"
npm install --omit=dev
if [[ ! -f "$BASE/.env" ]]; then
  echo
  echo -e "${C}VINCULACIÓN DE WHATSAPP${X}"
  read -rp 'Número WhatsApp con código de país (ej. 51987654321): ' NUMBER
  NUMBER=$(printf '%s' "$NUMBER" | tr -cd '0-9')
  [[ ${#NUMBER} -ge 8 && ${#NUMBER} -le 15 ]] || { echo -e "${R}Número inválido.${X}"; exit 1; }
  read -rp 'Nombre del bot [KevinTech Multi-Script]: ' BOT_NAME
  BOT_NAME=${BOT_NAME:-KevinTech Multi-Script}
  cat > "$BASE/.env" <<EOT
OWNER_WA_NUMBER="$NUMBER"
BOT_NAME="$BOT_NAME"
EOT
  chmod 600 "$BASE/.env"
fi
if [[ ! -f "$BASE/auth_info_baileys/creds.json" ]]; then
  NUMBER=$(sed -n 's/^OWNER_WA_NUMBER="\([0-9]*\)"/\1/p' "$BASE/.env")
  echo
  echo -e "${Y}Generando código de vinculación...${X}"
  node "$BASE/link.js" "$NUMBER"
fi
if [[ ! -f "$BASE/auth_info_baileys/creds.json" ]]; then
  echo -e "${R}No se confirmó la vinculación. Vuelve a ejecutar este instalador.${X}"
  exit 1
fi
cat > "/etc/systemd/system/$SERVICE" <<EOT
[Unit]
Description=KevinTech WhatsApp Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$BASE
ExecStart=/usr/bin/node $BASE/bot.js
Restart=always
RestartSec=5
User=root
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOT
systemctl daemon-reload
systemctl enable --now "$SERVICE"
echo -e "${G}WhatsApp instalado. Servicio: $SERVICE${X}"
echo 'Comprobar: systemctl status kevintech-whatsapp'
echo 'Ver logs: journalctl -u kevintech-whatsapp -f'
