# Seguridad de ManteniMax

## Controles presentes en el código

- Consultas SQL con parámetros (`?`) para valores recibidos; los formularios no se concatenan en sentencias SQL.
- Contraseñas almacenadas con bcrypt (factor de coste 12), nunca en texto plano.
- Cookies de sesión `HttpOnly`, `Secure` en producción, `SameSite=Lax` y caducidad de ocho horas.
- La cookie conserva solo ID, versión de sesión y token CSRF. El rol y los datos del perfil se consultan en la base de datos en cada petición autenticada.
- Lecturas privadas con autenticación; operaciones de escritura con rol administrador y token CSRF.
- Límite de intentos de login y límite general de solicitudes a la API.
- Helmet, Content Security Policy, `nosniff`, política de referer y protección contra framing.
- Conexión MySQL/TiDB con TLS y validación del certificado cuando `DB_SSL=true`.
- Validación de tipos, longitudes, fechas, cantidades e identificadores; claves foráneas y restricciones de unicidad en el esquema.
- Ajustes de stock registrados en `movimientos_stock` dentro de la misma transacción que modifica las existencias.

## Ejecutar pruebas de humo

Requiere Node.js 20 o superior y conectividad con el despliegue:

```bash
npm run security:smoke
```

Para probar otro entorno:

```bash
BASE_URL=https://tu-entorno.example.com npm run security:smoke
```

En PowerShell:

```powershell
$env:BASE_URL = "https://tu-entorno.example.com"
npm run security:smoke
```

Las pruebas son no destructivas. Comprueban cabeceras, HTTPS, salud del servicio, rechazo de acceso anónimo y una carga básica de SQL injection. No sustituyen una auditoría de penetración ni prueban rutas que requieren una sesión real de administrador.

## Límites que deben verificarse en el proveedor

- El tráfico navegador-servidor usa HTTPS al acceder por el dominio HTTPS de Render. La aplicación no puede imponer por sí sola la configuración TLS de todo el proveedor.
- La conexión a TiDB exige TLS si `DB_SSL=true`; verificar también en el panel de TiDB la política de cifrado en reposo y los permisos de la cuenta de base de datos.
- Los campos de negocio no están cifrados individualmente en la base de datos. Su protección en reposo depende de la configuración del proveedor y sus copias de seguridad. No afirmar que todo está cifrado sin confirmar esa configuración.
- `movimientos_stock` es una bitácora de aplicación, no un registro criptográficamente inmutable. Un administrador con privilegios directos de base de datos podría modificarla.
- Las pruebas solo describen el despliegue y momento en que se ejecutan. Revisar registros de Render y resultado del despliegue después de cada cambio.
- Usar credenciales de base de datos con privilegios mínimos; la cuenta de ejecución no debería tener permisos DDL si las migraciones se aplican por separado.
