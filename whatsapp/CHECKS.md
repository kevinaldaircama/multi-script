# Verificación y alcance

- El motor Python es una copia aislada del motor Telegram original. Su directorio, `.env`, offset, logs, backups y SQLite quedan en `/etc/kevintech/whatsapp`.
- La API local adapta `getUpdates`, `sendMessage`, `editMessageText`, `sendDocument`, `getFile`, `deleteMessage`, `answerCallbackQuery`, `getMe` y `deleteWebhook`.
- Los callback buttons se presentan como menú numérico; las respuestas numéricas se convierten en callback_query para conservar los handlers del motor.
- Documentos recibidos se guardan en el inbox local y se entregan al motor como `document`.
- La sesión de Baileys queda en `data/auth_info` y se restaura al reiniciar.
- No se importan ni se leen archivos de la base Telegram.
- Telegram Web Apps y callbacks `web_app_data` son capacidades específicas de Telegram y no pueden reproducirse literalmente en WhatsApp. Los flujos de anuncios/recompensas que dependan de WebApp requieren una pantalla web externa adaptada antes de considerarse equivalentes.
- El adapter solo procesa chats privados 1:1, no grupos.
