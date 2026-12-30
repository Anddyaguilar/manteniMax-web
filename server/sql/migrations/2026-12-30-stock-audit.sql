-- Ejecutar una vez en TiDB Cloud para instalaciones existentes.
CREATE TABLE IF NOT EXISTS movimientos_stock (
  MovimientoStockID BIGINT AUTO_INCREMENT PRIMARY KEY,
  TipoEntidad VARCHAR(30) NOT NULL,
  EntidadID INT NOT NULL,
  Campo VARCHAR(40) NOT NULL,
  ValorAnterior DECIMAL(14,2) NOT NULL,
  ValorNuevo DECIMAL(14,2) NOT NULL,
  UsuarioID INT NULL,
  Fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  Observacion VARCHAR(500) NULL,
  INDEX idx_movimientos_stock_entidad (TipoEntidad, EntidadID),
  INDEX idx_movimientos_stock_fecha (Fecha)
);
