-- Ejecutar una sola vez en la base de datos TiDB existente ANTES del despliegue del código que exige SesionVersion.
ALTER TABLE usuarios ADD COLUMN SesionVersion INT NOT NULL DEFAULT 0;
