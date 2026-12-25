#!/usr/bin/env bash
set -euo pipefail
SERVICE=kevintech-whatsapp
BASE=/etc/kevintech/whatsapp
while true; do
 clear || true
 echo '╔══════════════════════════════════════╗'
 echo '║       KEVINTECH WHATSAPP BOT         ║'
 echo '╚══════════════════════════════════════╝'
 echo '1) Instalar / vincular WhatsApp'
 echo '2) Ver estado'
 echo '3) Ver logs'
 echo '4) Reiniciar servicio'
 echo '5) Desconectar y borrar sesión'
 echo '0) Volver'
 read -rp 'Opción: ' op
 case "$op" in
  1) bash "$BASE/install.sh"; read -rp 'ENTER para continuar...';;
  2) systemctl status "$SERVICE" --no-pager || true; read -rp 'ENTER para continuar...';;
  3) journalctl -u "$SERVICE" -n 80 --no-pager || true; read -rp 'ENTER para continuar...';;
  4) systemctl restart "$SERVICE"; echo 'Servicio reiniciado.'; read -rp 'ENTER para continuar...';;
  5) read -rp '¿Borrar la sesión vinculada? [s/N]: ' ok; if [[ ${ok,,} == s ]]; then systemctl disable --now "$SERVICE" || true; rm -rf "$BASE/auth_info_baileys"; echo 'Sesión eliminada. Ejecuta instalar para vincular de nuevo.'; fi; read -rp 'ENTER para continuar...';;
  0) exit 0;; *) echo 'Opción inválida'; sleep 1;;
 esac
done
