# KevinTech WhatsApp

El bot reutiliza el motor funcional del bot Telegram en una instalación separada (`/etc/kevintech/whatsapp`) y traduce su API de mensajería a WhatsApp Web mediante Baileys. Los datos, usuarios, permisos, cuotas e historial se guardan en `whatsapp.db`, independientes de `telegram/bot.db`.

## Instalación
Desde el instalador general, responde Sí cuando pregunte por WhatsApp. También puedes ejecutar `bash /etc/kevintech/whatsapp/install.sh`.

## Menús
Los botones inline de Telegram se presentan como opciones numeradas en WhatsApp. Responde con el número. Las funciones de miniaplicación Telegram (WebApp) no tienen equivalente directo en WhatsApp; sus flujos que dependan de `web_app_data` requieren adaptación específica.

## Vinculación
El instalador permite QR o código de emparejamiento. El QR/código se muestra en el registro del servicio `kevintech-whatsapp-adapter`.

## Servicios
- `kevintech-whatsapp-adapter.service`: sesión WhatsApp y API local compatible.
- `kevintech-whatsapp-bot.service`: motor de funciones y base de datos independiente.

## Seguridad
No compartas la carpeta `data/auth_info`: contiene la sesión vinculada. La integración usa WhatsApp Web no oficial, no la API oficial de Meta. El uso puede estar sujeto a cambios o restricciones de WhatsApp.
