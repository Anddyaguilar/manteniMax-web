-- Comprobaciones de integridad de solo lectura para TiDB/MySQL.
-- Ejecutar en phpMyAdmin o consola con una cuenta de lectura. No modifica datos.
-- Cada consulta devuelve únicamente posibles anomalías para revisar.

-- 1. Existencias o mínimos negativos.
SELECT 'insumos' AS tabla, InsumoID AS id, Nombre AS nombre, Existencia AS existencia, StockMinimo AS minimo
FROM insumos WHERE Existencia < 0 OR StockMinimo < 0
UNION ALL
SELECT 'repuestos', RepuestoID, Nombre, ExistenciaBuena, StockMinimo
FROM repuestos WHERE ExistenciaBuena < 0 OR ExistenciaDanada < 0 OR StockMinimo < 0;

-- 2. Registros sin equipo relacionado (si hay datos heredados anteriores a las FK).
SELECT 'mantenimientos_sin_equipo' AS problema, m.MantenimientoID AS id
FROM mantenimientos m LEFT JOIN equipos e ON e.EquipoID = m.EquipoID
WHERE e.EquipoID IS NULL;

-- 3. Equipos con ubicación que no existe.
SELECT 'equipo_ubicacion_inexistente' AS problema, e.EquipoID AS id, e.UbicacionID AS ubicacionId
FROM equipos e LEFT JOIN ubicaciones u ON u.UbicacionID = e.UbicacionID
WHERE e.UbicacionID IS NOT NULL AND u.UbicacionID IS NULL;

-- 4. Usuarios con correo duplicado ignorando mayúsculas/minúsculas.
SELECT LOWER(TRIM(Email)) AS correo_normalizado, COUNT(*) AS cantidad
FROM usuarios GROUP BY LOWER(TRIM(Email)) HAVING COUNT(*) > 1;

-- 5. Usuarios con hash de contraseña que no parece bcrypt.
-- Revisar manualmente; no mostrar el hash completo en informes compartidos.
SELECT UsuarioID, Email FROM usuarios
WHERE PasswordHash IS NULL OR PasswordHash NOT LIKE '$2%';

-- 6. Mantenimientos completados con fecha futura o campos obligatorios vacíos.
SELECT MantenimientoID, EquipoID, Fecha, Estado, Tipo
FROM mantenimientos
WHERE (LOWER(Estado) IN ('completado','completada','finalizado','finalizada') AND Fecha > CURRENT_DATE())
   OR Fecha IS NULL OR EquipoID IS NULL OR TRIM(Tipo) = '';

-- 7. Bitácora de stock con cantidades incoherentes o usuario eliminado.
SELECT ms.MovimientoStockID, ms.TipoEntidad, ms.EntidadID, ms.ValorAnterior, ms.ValorNuevo, ms.UsuarioID
FROM movimientos_stock ms LEFT JOIN usuarios u ON u.UsuarioID = ms.UsuarioID
WHERE ms.ValorAnterior < 0 OR ms.ValorNuevo < 0
   OR (ms.UsuarioID IS NOT NULL AND u.UsuarioID IS NULL)
   OR ms.TipoEntidad NOT IN ('insumo','repuesto');

-- 8. Bitácora de stock que no coincide con la existencia actual.
-- Es un indicador para revisión: puede ser legítimo si hubo movimientos posteriores.
SELECT ms.TipoEntidad, ms.EntidadID, ms.Campo, ms.ValorNuevo AS ultimoValorAuditado,
       CASE
         WHEN ms.TipoEntidad = 'insumo' THEN (SELECT i.Existencia FROM insumos i WHERE i.InsumoID = ms.EntidadID)
         WHEN ms.TipoEntidad = 'repuesto' AND ms.Campo = 'existencia_buena' THEN (SELECT r.ExistenciaBuena FROM repuestos r WHERE r.RepuestoID = ms.EntidadID)
         WHEN ms.TipoEntidad = 'repuesto' AND ms.Campo = 'existencia_danada' THEN (SELECT r.ExistenciaDanada FROM repuestos r WHERE r.RepuestoID = ms.EntidadID)
         ELSE NULL
       END AS existenciaActual
FROM movimientos_stock ms
JOIN (SELECT TipoEntidad, EntidadID, Campo, MAX(MovimientoStockID) AS ultimoMovimiento
      FROM movimientos_stock GROUP BY TipoEntidad, EntidadID, Campo) ult
  ON ult.ultimoMovimiento = ms.MovimientoStockID
WHERE (ms.TipoEntidad = 'insumo' AND (SELECT i.Existencia FROM insumos i WHERE i.InsumoID = ms.EntidadID) <> ms.ValorNuevo)
   OR (ms.TipoEntidad = 'repuesto' AND ms.Campo = 'existencia_buena' AND (SELECT r.ExistenciaBuena FROM repuestos r WHERE r.RepuestoID = ms.EntidadID) <> ms.ValorNuevo)
   OR (ms.TipoEntidad = 'repuesto' AND ms.Campo = 'existencia_danada' AND (SELECT r.ExistenciaDanada FROM repuestos r WHERE r.RepuestoID = ms.EntidadID) <> ms.ValorNuevo);
