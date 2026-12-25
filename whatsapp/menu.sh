#!/usr/bin/env bash
set -euo pipefail
A=kevintech-whatsapp-adapter.service
B=kevintech-whatsapp-bot.service
while true; do
 clear || true
 echo "╔══════════════════════════════════════════════╗"
 echo "║        KEVINTECH WHATSAPP BOT                ║"
 echo "╚══════════════════════════════════════════════╝"
 echo "1) Instalar / actualizar"
 echo "2) Ver QR o código / registros"
 echo "3) Estado"
 echo "4) Reiniciar"
 echo "5) Desconectar y borrar sesión"
 echo "6) Desinstalar servicios (conservar datos)"
 echo "0) Volver"
 read -r -p "Opción: " op
 case "$op" in
  1) bash /etc/kevintech/whatsapp/install.sh;;
  2) journalctl -u "$A" -n 100 -f;;
  3) systemctl --no-pager status "$A" "$B"; read -r -p "ENTER...";;
  4) systemctl restart "$A" "$B";;
  5) systemctl stop "$A" "$B"; rm -rf /etc/kevintech/whatsapp/data/auth_info; systemctl start "$A" "$B";;
  6) systemctl disable --now "$A" "$B" || true; rm -f "/etc/systemd/system/$A" "/etc/systemd/system/$B"; systemctl daemon-reload;;
  0) exit 0;;
  *) echo "Opción inválida"; sleep 1;;
 esac
done
