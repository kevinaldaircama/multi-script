#!/usr/bin/env bash
set -euo pipefail
BASE="/etc/kevintech"
SRC="$(cd "$(dirname "$0")" && pwd)"
TD="$BASE/whatsapp"
ADAPTER="kevintech-whatsapp-adapter.service"
BOT="kevintech-whatsapp-bot.service"
C="\033[1;96m"; G="\033[1;92m"; Y="\033[1;93m"; R="\033[1;91m"; X="\033[0m"
[[ $EUID -eq 0 ]] || { echo -e "${R}Ejecuta como root.${X}"; exit 1; }
mkdir -p "$TD"/{logs,backups,data}
if [[ "$SRC" != "$TD" ]]; then
  cp "$SRC/bot.py" "$SRC/index.mjs" "$SRC/package.json" "$TD/"
fi
chmod 700 "$TD/bot.py"
if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
  echo -e "${Y}Instalando Node.js 22...${X}"
  apt-get update -y
  apt-get install -y ca-certificates curl
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  chmod a+r /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" >/etc/apt/sources.list.d/nodesource.list
  apt-get update -y
  apt-get install -y nodejs
fi
command -v python3 >/dev/null 2>&1 || apt-get install -y python3
echo -e "${C}Instalando dependencias de WhatsApp...${X}"
cd "$TD"
npm install --omit=dev
if [[ ! -f "$TD/.env" ]]; then
  echo
  echo "Vinculación de WhatsApp"
  read -r -p "Número de WhatsApp con código de país (ej. 519XXXXXXXX): " PHONE
  PHONE="$(printf '%s' "$PHONE" | tr -cd '0-9')"
  [[ "$PHONE" =~ ^[1-9][0-9]{7,14}$ ]] || { echo -e "${R}Número inválido.${X}"; exit 1; }
  echo "Método de vinculación:"
  echo "1) QR"
  echo "2) Código de vinculación"
  read -r -p "Selecciona [1/2]: " MODE
  [[ "$MODE" == "2" ]] && PAIR="code" || PAIR="qr"
  read -r -p "Número administrador (ENTER para usar el mismo): " ADMIN
  ADMIN="$(printf '%s' "${ADMIN:-$PHONE}" | tr -cd '0-9')"
  [[ "$ADMIN" =~ ^[1-9][0-9]{7,14}$ ]] || { echo -e "${R}Número administrador inválido.${X}"; exit 1; }
  TOKEN="WA_$(openssl rand -hex 24)"
  cat >"$TD/.env" <<EOF
BOT_TOKEN="$TOKEN"
ADMIN_ID="$ADMIN"
WA_PHONE="$PHONE"
WA_PAIRING_MODE="$PAIR"
WA_LOCAL_TOKEN="$TOKEN"
WA_ADAPTER_PORT="8765"
EOF
  chmod 600 "$TD/.env"
fi
set -a; source "$TD/.env"; set +a
cat >/etc/systemd/system/$ADAPTER <<EOF
[Unit]
Description=KevinTech WhatsApp Web Adapter
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
WorkingDirectory=$TD
EnvironmentFile=$TD/.env
ExecStart=/usr/bin/node $TD/index.mjs
Restart=always
RestartSec=5
User=root
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=$TD
[Install]
WantedBy=multi-user.target
EOF
cat >/etc/systemd/system/$BOT <<EOF
[Unit]
Description=KevinTech WhatsApp Bot Engine
After=network-online.target $ADAPTER
Wants=network-online.target
[Service]
Type=simple
WorkingDirectory=$TD
EnvironmentFile=$TD/.env
ExecStart=/usr/bin/python3 $TD/bot.py
Restart=always
RestartSec=5
User=root
Environment=PYTHONUNBUFFERED=1
[Install]
WantedBy=multi-user.target
EOF
ln -sf "$TD/menu.sh" /usr/local/bin/whatsapp
systemctl daemon-reload
systemctl enable "$ADAPTER" "$BOT" >/dev/null
systemctl restart "$ADAPTER"
sleep 3
systemctl restart "$BOT"
echo
echo -e "${G}WhatsApp instalado. La sesión se conserva en $TD/data/auth_info.${X}"
echo "El QR/código aparecerá en los registros del adaptador:"
echo "  journalctl -u $ADAPTER -f"
echo "Estado:"
systemctl --no-pager --full status "$ADAPTER" "$BOT" || true
