# Despliegue inicial de ManteniMax

## 1. Base de datos
1. Crea una base de datos MySQL compatible (por ejemplo, TiDB Cloud Starter).
2. Autoriza la conexión desde el servicio de Render según las instrucciones actuales del proveedor.
3. Ejecuta el contenido de `server/sql/schema.sql` en la base de datos.
4. Guarda host, puerto, base, usuario y contraseña para configurarlos como variables privadas en Render.

## 2. Publicar en Render
1. En Render, elige **New > Blueprint** o crea un **Web Service** conectado a este repositorio.
2. Render leerá `render.yaml` para preparar el servicio.
3. Configura `DB_HOST`, `DB_NAME`, `DB_USER` y `DB_PASSWORD` con los valores de la base de datos.
4. Mantén `DB_SSL=true` si el proveedor requiere TLS.
5. Espera a que finalice la compilación y verifica `https://TU-SERVICIO.onrender.com/api/health`.

## Estado actual
Este repositorio es un esqueleto funcional inicial: incluye un panel de consulta y endpoints de lectura. Todavía no implementa autenticación de usuarios ni operaciones completas de alta/edición/eliminación, importación automatizada del Excel ni alertas programadas. No debe utilizarse aún como sistema productivo con información sensible. Esas funciones deben desarrollarse y probarse antes de su uso real.
