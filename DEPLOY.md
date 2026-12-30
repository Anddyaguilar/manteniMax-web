# Despliegue de ManteniMax

## Variables privadas en Render

En el servicio `mantenimax-web`, abre **Environment** y confirma estas variables:

- `DB_HOST`: host de TiDB Cloud.
- `DB_PORT`: `4000`.
- `DB_NAME`: `manteniMax`.
- `DB_USER`: usuario de TiDB Cloud.
- `DB_PASSWORD`: contraseña actual de TiDB Cloud.
- `DB_SSL`: `true`.
- `SESSION_SECRET`: secreto aleatorio de al menos 32 caracteres (Render debe generarlo).
- `ADMIN_EMAIL`: correo para la primera cuenta administradora.
- `ADMIN_PASSWORD`: contraseña temporal fuerte para esa cuenta, mínimo 12 caracteres y máximo 128.

Nunca pongas contraseñas en GitHub, en el navegador ni en mensajes. Introduce los valores solo en Environment de Render. Si una contraseña de base de datos se compartió públicamente alguna vez, cámbiala en TiDB Cloud y actualiza Render.

## Primera cuenta

La tabla `usuarios` no se crea automáticamente en una base de datos vacía. Debes ejecutar `server/sql/schema.sql` una vez antes del primer arranque. Si no existen usuarios y están configuradas `ADMIN_EMAIL` y `ADMIN_PASSWORD`, se crea una cuenta administradora con contraseña almacenada como hash bcrypt. Las variables se usan únicamente para el primer usuario; cambiar esas variables no cambia la contraseña de una cuenta que ya exista. Guarda la contraseña en un gestor seguro. Para cambiarla después, se debe implementar un flujo administrativo de restablecimiento o ejecutar una actualización controlada del hash en la base de datos.

Si la base de datos ya contiene usuarios, no se crea otro administrador automáticamente. No existe registro público de cuentas.

## Migraciones antes del despliegue

En una base TiDB ya existente, ejecuta primero `server/sql/migrations/2026-12-30-session-version.sql` y `server/sql/migrations/2026-12-30-stock-audit.sql` desde el SQL Editor de TiDB Cloud. La primera añade `SesionVersion` a `usuarios`; la segunda crea el registro de auditoría de cambios de inventario. Haz una copia de seguridad antes de ejecutar cambios de esquema. El servidor actualizado necesita ambas migraciones para completar todas las funciones nuevas. No pruebes el login hasta que la primera migración termine correctamente.

## Despliegue

1. Aplica las migraciones SQL indicadas antes de desplegar código que las requiera.
2. Render despliega automáticamente los cambios de la rama `main`.
3. Espera a que el despliegue termine correctamente.
4. Comprueba `https://mantenimax-web.onrender.com/api/health`. Debe devolver `{"status":"ok","database":"connected"}`.
5. Abre la URL principal e inicia sesión con tu cuenta administradora.
6. Entra en **Equipos** y prueba **Agregar equipo**.

## Medidas implementadas

- Inicio de sesión, sesión firmada en cookie `HttpOnly`, `Secure` en producción y `SameSite=Lax`.
- Contraseñas almacenadas con bcrypt; no hay endpoint de registro público.
- Limitación de intentos de inicio de sesión.
- Consultas SQL parametrizadas y validación de campos en el servidor.
- Protección CSRF para cambios de datos y validación del origen de las peticiones.
- Cabeceras de seguridad mediante Helmet y política CSP.
- API de datos protegida por sesión; el navegador no recibe credenciales de la base de datos.
- Alta, edición y retiro lógico de equipos, restringidos a administradores.
- La sesión valida en cada petición que la cuenta siga activa y conserve su versión de sesión.

## Límites pendientes antes de usar con datos sensibles

Este es un endurecimiento inicial, no una certificación de seguridad ni una garantía contra todos los ataques. Aún se recomienda agregar recuperación de contraseña, gestión de usuarios/roles desde una interfaz administrativa, registro de auditoría, copias de seguridad verificadas, pruebas automatizadas y una revisión externa. La cuenta de TiDB usada por la aplicación debe tener solo los permisos SQL necesarios, no privilegios administrativos. Configura la lista de acceso de TiDB para permitir solo las IP de salida de Render que correspondan; no abras la base a todo Internet.
