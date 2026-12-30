require("dotenv").config();
const express = require("express");
const path = require("path");
const helmet = require("helmet");
const cookieSession = require("cookie-session");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const { randomBytes } = require("crypto");
const db = require("./db");

const app = express();
const production = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET debe configurarse con al menos 32 caracteres en el entorno.");
}

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: production ? [] : null
    }
  },
  referrerPolicy: { policy: "no-referrer" }
}));
app.use(express.json({ limit: "20kb", strict: true }));
app.use(cookieSession({
  name: "mantenimax_session",
  keys: [sessionSecret],
  httpOnly: true,
  secure: production,
  sameSite: "lax",
  path: "/",
  maxAge: 8 * 60 * 60 * 1000
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo." }
});

function sameOrigin(req, res, next) {
  const origin = req.get("origin");
  const changesState = !["GET", "HEAD", "OPTIONS"].includes(req.method);

  // Los navegadores envían Origin en solicitudes que cambian datos.
  // Rechazarlo ausente evita excepciones peligrosas en los endpoints de escritura.
  if (changesState && !origin) {
    return res.status(403).json({ error: "La solicitud debe incluir un origen válido." });
  }
  if (!origin) return next();

  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host !== req.get("host") || (production && parsedOrigin.protocol !== "https:")) {
      return res.status(403).json({ error: "Origen de petición no permitido." });
    }
  } catch {
    return res.status(403).json({ error: "Origen de petición no válido." });
  }
  next();
}
// Modo mantenimiento: activar con MAINTENANCE_MODE=true en el entorno del servidor.
function maintenanceEnabled() {
  return String(process.env.MAINTENANCE_MODE || "").trim().toLowerCase() === "true";
}
app.use((req, res, next) => {
  if (!maintenanceEnabled() || req.path === "/api/health" || req.path === "/maintenance.html" || req.path === "/maintenance.css") return next();
  res.set("Cache-Control", "no-store");
  if (req.path.startsWith("/api/")) return res.status(503).json({ error: "ManteniMax está temporalmente en mantenimiento. Inténtalo más tarde." });
  if (req.method === "GET" || req.method === "HEAD") return res.status(503).sendFile(path.join(__dirname, "../../client/maintenance.html"));
  return res.status(503).send("ManteniMax está temporalmente en mantenimiento.");
});

app.use("/api", sameOrigin);
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Pragma", "no-cache");
  next();
});
app.use("/api", rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Demasiadas peticiones. Espera un momento e inténtalo de nuevo." } }));

// Si alguien abre una URL de la API directamente en el navegador, mostrar una
// página genérica en vez de presentar una respuesta técnica en pantalla.
// Las llamadas de la aplicación (JSON/fetch) siguen recibiendo respuestas JSON.
app.use("/api", (req, res, next) => {
  const accept = req.get("accept") || "";
  const browserNavigation = /text\/html/i.test(accept) && !/application\/json/i.test(accept);
  if (!browserNavigation || req.path === "/health" || !["GET", "HEAD"].includes(req.method)) {
    return next();
  }
  return res.status(404).sendFile(path.join(__dirname, "../../client/api-error.html"));
});

// La cookie solo conserva identificadores y el token CSRF; los datos del usuario
// y el rol se consultan en la base de datos para no confiar en datos del cliente.
async function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: "Debes iniciar sesión." });
  try {
    const [rows] = await db.query(
      "SELECT UsuarioID, Nombre, Email, Rol, Activo, SesionVersion FROM usuarios WHERE UsuarioID = ? LIMIT 1",
      [req.session.userId]
    );
    const user = rows[0];
    if (!user || Number(user.Activo) !== 1 || Number(user.SesionVersion) !== Number(req.session.version)) {
      req.session = null;
      res.clearCookie("mantenimax_session", { path: "/" });
      return res.status(401).json({ error: "Sesión revocada o no válida. Inicia sesión de nuevo." });
    }
    req.user = user;
    next();
  } catch (error) {
    if (error.code === "ER_BAD_FIELD_ERROR") {
      return res.status(503).json({ error: "Falta aplicar la migración de seguridad de sesiones en la base de datos." });
    }
    next(error);
  }
}
function normalizeRole(value) {
  const role = String(value || "").trim().toLowerCase();
  return ["admin", "administrador", "administrator"].includes(role) ? "admin" : "user";
}
function requireAdmin(req, res, next) {
  if (normalizeRole(req.user?.Rol) !== "admin") {
    return res.status(403).json({ error: "Esta operación requiere permisos de administrador." });
  }
  next();
}
function csrfProtection(req, res, next) {
  if (!req.session?.userId) return res.status(401).json({ error: "Debes iniciar sesión." });
  const token = req.get("x-csrf-token");
  if (!token || token !== req.session.csrfToken) {
    return res.status(403).json({ error: "Token de seguridad inválido. Actualiza la página e inténtalo de nuevo." });
  }
  next();
}
function cleanString(value, max, { required = false } = {}) {
  if (value === undefined || value === null || value === "") return required ? null : null;
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  if (required && !v) return null;
  if (v.length > max) return undefined;
  return v || null;
}
function validDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(value + "T00:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? undefined : value;
}
function managuaToday() { const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Managua", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()); const p = Object.fromEntries(parts.map(x => [x.type, x.value])); return p.year + "-" + p.month + "-" + p.day; }
function validationError(res) {
  return res.status(400).json({ error: "Revisa los campos: hay valores vacíos, demasiado largos o con formato incorrecto." });
}

async function initialize() {
  // La tabla usuarios se administra mediante server/sql/schema.sql.
  // La cuenta de ejecución no necesita privilegios DDL (CREATE TABLE).
  const [users] = await db.query("SELECT COUNT(*) AS total FROM usuarios");
  if (Number(users[0].total) === 0 && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = String(process.env.ADMIN_EMAIL).trim().toLowerCase();
    const password = String(process.env.ADMIN_PASSWORD);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
      throw new Error("ADMIN_EMAIL no es válido o ADMIN_PASSWORD no cumple la longitud de 12 a 128 caracteres.");
    }
    const hash = await bcrypt.hash(password, 12);
    await db.query("INSERT INTO usuarios (Nombre, Email, PasswordHash, Rol) VALUES (?, ?, ?, 'admin')", ["Administrador", email, hash]);
    console.log("Cuenta inicial de administrador creada desde variables de entorno.");
  }
}

// Endpoint mínimo para el chequeo de disponibilidad del alojamiento.
// Devuelve solo un 204 sin cuerpo: no expone información de la aplicación ni de la base de datos.
app.get("/api/health", async (_req, res) => {
  try {
    await db.query("SELECT 1");
    return res.status(204).end();
  } catch {
    return res.status(503).end();
  }
});

app.post("/api/auth/login", loginLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (email.length > 190 || password.length > 128 || !email || !password) {
    return res.status(400).json({ error: "Introduce correo y contraseña." });
  }
  try {
    const [rows] = await db.query(
      "SELECT UsuarioID AS id, Nombre AS nombre, Email AS email, PasswordHash AS passwordHash, Rol AS rol, Activo AS activo, SesionVersion AS version FROM usuarios WHERE Email = ? LIMIT 1",
      [email]
    );
    const user = rows[0];
    const dummyHash = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
    const valid = await bcrypt.compare(password, user ? user.passwordHash : dummyHash).catch(() => false);
    if (!valid || !user.activo) return res.status(401).json({ error: "Correo o contraseña incorrectos." });
    req.session = {
      userId: user.id,
      version: Number(user.version),
      csrfToken: randomBytes(32).toString("hex")
    };
    res.json({ user: { id: user.id, email: user.email, nombre: user.nombre, rol: normalizeRole(user.rol) }, csrfToken: req.session.csrfToken });
  } catch {
    res.status(500).json({ error: "No se pudo iniciar sesión." });
  }
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.UsuarioID,
      email: req.user.Email,
      nombre: req.user.Nombre,
      rol: normalizeRole(req.user.Rol)
    },
    csrfToken: req.session.csrfToken
  });
});
app.post("/api/auth/logout", requireAuth, csrfProtection, async (req, res) => {
  try { await db.query("UPDATE usuarios SET SesionVersion = SesionVersion + 1 WHERE UsuarioID = ?", [req.session.userId]); } catch { return res.status(500).json({ error: "No se pudo invalidar la sesión." }); }
  req.session = null;
  res.clearCookie("mantenimax_session", { path: "/" });
  res.status(204).end();
});

app.get("/api/dashboard", requireAuth, async (_req, res) => {
  try {
    const [[e]] = await db.query("SELECT COUNT(*) AS total FROM equipos");
    const [[m]] = await db.query("SELECT COUNT(*) AS total FROM mantenimientos");
    const [[i]] = await db.query("SELECT COUNT(*) AS total FROM insumos");
    const [[r]] = await db.query("SELECT COUNT(*) AS total FROM repuestos");
    const [[u]] = await db.query("SELECT COUNT(*) AS total FROM ubicaciones");
    const [[a]] = await db.query("SELECT (SELECT COUNT(*) FROM insumos WHERE Existencia <= StockMinimo) + (SELECT COUNT(*) FROM repuestos WHERE ExistenciaBuena <= StockMinimo) AS total");
    res.json({ equipos: e.total, mantenimientos: m.total, insumos: i.total, repuestos: r.total, ubicaciones: u.total, alertas: a.total });
  } catch {
    res.status(500).json({ error: "No se pudo cargar el resumen." });
  }
});

const endpoints = {
  equipos: "SELECT e.EquipoID AS id, e.Codigo AS codigo, e.Nombre AS nombre, e.Tipo AS tipo, e.Marca AS marca, e.Modelo AS modelo, e.Procesador AS procesador, e.RAM AS ram, e.Almacenamiento AS almacenamiento, e.SistemaOperativo AS sistemaOperativo, e.Tecnologia AS tecnologia, e.Conexion AS conexion, e.Resolucion AS resolucion, e.Color AS color, e.Capacidad AS capacidad, e.DireccionIP AS direccionIP, e.Observaciones AS observaciones, e.Estado AS estado, e.FechaCompra AS fechaCompra, e.UbicacionID AS ubicacionId, u.Nombre AS ubicacion FROM equipos e LEFT JOIN ubicaciones u ON u.UbicacionID = e.UbicacionID ORDER BY e.EquipoID DESC",
  mantenimientos: "SELECT m.MantenimientoID AS id, m.EquipoID AS equipo, e.Nombre AS equipoNombre, m.Tipo AS tipo, m.Fecha AS fecha, m.Descripcion AS descripcion, m.Estado AS estado, m.Tecnico AS tecnico, (SELECT MAX(h.Fecha) FROM mantenimientos h WHERE h.EquipoID = m.EquipoID AND LOWER(h.Estado) IN ('completado','completada','finalizado','finalizada')) AS ultimoMantenimiento, DATE_ADD((SELECT MAX(h.Fecha) FROM mantenimientos h WHERE h.EquipoID = m.EquipoID AND LOWER(h.Estado) IN ('completado','completada','finalizado','finalizada')), INTERVAL 6 MONTH) AS proximoMantenimiento FROM mantenimientos m JOIN equipos e ON e.EquipoID = m.EquipoID ORDER BY m.Fecha DESC",
  insumos: "SELECT InsumoID AS id, Nombre AS nombre, Existencia AS existencia, StockMinimo AS minimo, Unidad AS unidad FROM insumos ORDER BY Nombre",
  repuestos: "SELECT RepuestoID AS id, Codigo AS codigo, Nombre AS nombre, ExistenciaBuena AS existencia, ExistenciaDanada AS danados, StockMinimo AS minimo FROM repuestos ORDER BY Nombre",
  ubicaciones: "SELECT UbicacionID AS id, Nombre AS nombre, Descripcion AS descripcion FROM ubicaciones ORDER BY Nombre"
};
app.get("/api/mantenimientos/alertas", requireAuth, async (_req, res) => {
  try {
    const [rows] = await db.query("SELECT e.EquipoID AS equipoId, e.Codigo AS codigo, e.Nombre AS equipo, h.ultimoMantenimiento AS ultimoMantenimiento, DATE_ADD(h.ultimoMantenimiento, INTERVAL 6 MONTH) AS proximoMantenimiento FROM equipos e LEFT JOIN (SELECT EquipoID, MAX(Fecha) AS ultimoMantenimiento FROM mantenimientos WHERE LOWER(Estado) IN ('completado','completada','finalizado','finalizada') GROUP BY EquipoID) h ON h.EquipoID = e.EquipoID WHERE LOWER(COALESCE(e.Estado, '')) NOT IN ('fuera de servicio','retirado') ORDER BY proximoMantenimiento IS NULL DESC, proximoMantenimiento ASC");
    const today = managuaToday();
    const limitDate = new Date(today + "T00:00:00Z");
    limitDate.setUTCDate(limitDate.getUTCDate() + 30);
    const limit = limitDate.toISOString().slice(0, 10);
    const alerts = rows.map(row => { const next = row.proximoMantenimiento ? String(row.proximoMantenimiento).slice(0,10) : null; return {...row, estadoCiclo: !next ? "Sin historial" : next < today ? "Vencido" : next <= limit ? "Próximo" : "Al día"}; }).filter(row => row.estadoCiclo !== "Al día");
    res.json(alerts);
  } catch (err) { console.error("Error consultando alertas de mantenimiento:", err.code || err.message); res.status(500).json({error:"No se pudieron consultar las alertas de mantenimiento."}); }
});

app.get("/api/reportes", requireAuth, async (_req, res) => {
  try {
    const [[equipos]] = await db.query("SELECT COUNT(*) AS total FROM equipos");
    const [[mantenimientos]] = await db.query("SELECT COUNT(*) AS total FROM mantenimientos");
    const [[insumos]] = await db.query("SELECT COUNT(*) AS total FROM insumos");
    const [[repuestos]] = await db.query("SELECT COUNT(*) AS total FROM repuestos");
    const [[stockBajo]] = await db.query("SELECT COUNT(*) AS total FROM insumos WHERE Existencia <= StockMinimo");
    const [[repuestosBajos]] = await db.query("SELECT COUNT(*) AS total FROM repuestos WHERE ExistenciaBuena <= StockMinimo");
    const [[pendientes]] = await db.query("SELECT COUNT(*) AS total FROM mantenimientos WHERE LOWER(Estado) IN ('pendiente','en proceso')");
    const [ciclo] = await db.query("SELECT e.EquipoID AS equipoId, e.Codigo AS codigo, e.Nombre AS equipo, (SELECT MAX(m.Fecha) FROM mantenimientos m WHERE m.EquipoID=e.EquipoID AND LOWER(m.Estado) IN ('completado','completada','finalizado','finalizada')) AS ultimoMantenimiento, DATE_ADD((SELECT MAX(m.Fecha) FROM mantenimientos m WHERE m.EquipoID=e.EquipoID AND LOWER(m.Estado) IN ('completado','completada','finalizado','finalizada')), INTERVAL 6 MONTH) AS proximoMantenimiento FROM equipos e WHERE LOWER(e.Estado) NOT IN ('fuera de servicio','retirado') ORDER BY proximoMantenimiento ASC");
    res.json({resumen:[{indicador:"Equipos registrados",valor:Number(equipos.total)},{indicador:"Mantenimientos históricos",valor:Number(mantenimientos.total)},{indicador:"Mantenimientos pendientes/en proceso",valor:Number(pendientes.total)},{indicador:"Insumos con stock bajo",valor:Number(stockBajo.total)},{indicador:"Repuestos con stock bajo",valor:Number(repuestosBajos.total)}], ciclo:ciclo.map(row=>({...row,ultimoMantenimiento:row.ultimoMantenimiento?String(row.ultimoMantenimiento).slice(0,10):null,proximoMantenimiento:row.proximoMantenimiento?String(row.proximoMantenimiento).slice(0,10):null}))});
  } catch (err) { console.error("Error generando reportes:", err.code || err.message); res.status(500).json({error:"No se pudieron generar los reportes."}); }
});

for (const [route, sql] of Object.entries(endpoints)) {
  app.get("/api/" + route, requireAuth, async (_req, res) => {
    try {
      const [rows] = await db.query(sql);
      res.json(rows);
    } catch {
      res.status(500).json({ error: "No se pudo consultar " + route + "." });
    }
  });
}

app.post("/api/equipos", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const b = req.body || {};
  const codigo = cleanString(b.codigo, 80), nombre = cleanString(b.nombre, 180, { required: true });
  const tipo = cleanString(b.tipo, 100), marca = cleanString(b.marca, 100), modelo = cleanString(b.modelo, 100);
  const procesador = cleanString(b.procesador, 180), ram = cleanString(b.ram, 80), almacenamiento = cleanString(b.almacenamiento, 120);
  const sistemaOperativo = cleanString(b.sistemaOperativo, 120), tecnologia = cleanString(b.tecnologia, 100);
  const conexion = cleanString(b.conexion, 120), resolucion = cleanString(b.resolucion, 120);
  const color = b.color === "" || b.color === null || b.color === undefined ? null : (b.color === true || b.color === 1 || b.color === "1" ? 1 : 0);
  const capacidad = cleanString(b.capacidad, 120), direccionIP = cleanString(b.direccionIP, 45), observaciones = cleanString(b.observaciones, 5000);
  const estado = cleanString(b.estado ?? "Activo", 40, { required: true }), fechaCompra = validDate(b.fechaCompra);
  const ubicacionId = b.ubicacionId === "" || b.ubicacionId === null || b.ubicacionId === undefined ? null : Number(b.ubicacionId);
  if (codigo === undefined || !nombre || nombre === undefined || tipo === undefined || marca === undefined || modelo === undefined || procesador === undefined || ram === undefined || almacenamiento === undefined || sistemaOperativo === undefined || tecnologia === undefined || conexion === undefined || resolucion === undefined || capacidad === undefined || direccionIP === undefined || observaciones === undefined || !estado || !["Activo","En mantenimiento","Fuera de servicio","Retirado"].includes(estado) || estado === undefined || fechaCompra === undefined || (ubicacionId !== null && (!Number.isInteger(ubicacionId) || ubicacionId < 1))) return validationError(res);
  try {
    const [result] = await db.query("INSERT INTO equipos (Codigo, Nombre, Tipo, Marca, Modelo, Procesador, RAM, Almacenamiento, SistemaOperativo, Tecnologia, Conexion, Resolucion, Color, Capacidad, DireccionIP, Observaciones, UbicacionID, Estado, FechaCompra) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [codigo, nombre, tipo, marca, modelo, procesador, ram, almacenamiento, sistemaOperativo, tecnologia, conexion, resolucion, color, capacidad, direccionIP, observaciones, ubicacionId, estado, fechaCompra]);
    res.status(201).json({ id: result.insertId, message: "Equipo registrado correctamente." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ya existe un equipo con ese código." });
    if (err.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "La ubicación seleccionada no existe." });
    res.status(500).json({ error: "No se pudo registrar el equipo." });
  }
});

app.put("/api/equipos/:id", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "ID de equipo inválido." });
  const b = req.body || {};
  if (!["codigo","nombre","tipo","marca","modelo","procesador","ram","almacenamiento","sistemaOperativo","tecnologia","conexion","resolucion","color","capacidad","direccionIP","observaciones","estado","fechaCompra","ubicacionId"].every(key => Object.prototype.hasOwnProperty.call(b, key))) return validationError(res);
  const codigo = cleanString(b.codigo, 80), nombre = cleanString(b.nombre, 180, { required: true });
  const tipo = cleanString(b.tipo, 100), marca = cleanString(b.marca, 100), modelo = cleanString(b.modelo, 100);
  const procesador = cleanString(b.procesador, 180), ram = cleanString(b.ram, 80), almacenamiento = cleanString(b.almacenamiento, 120);
  const sistemaOperativo = cleanString(b.sistemaOperativo, 120), tecnologia = cleanString(b.tecnologia, 100);
  const conexion = cleanString(b.conexion, 120), resolucion = cleanString(b.resolucion, 120);
  const color = b.color === "" || b.color === null || b.color === undefined ? null : (b.color === true || b.color === 1 || b.color === "1" ? 1 : 0);
  const capacidad = cleanString(b.capacidad, 120), direccionIP = cleanString(b.direccionIP, 45), observaciones = cleanString(b.observaciones, 5000);
  const estado = cleanString(b.estado ?? "Activo", 40, { required: true }), fechaCompra = validDate(b.fechaCompra);
  const ubicacionId = b.ubicacionId === "" || b.ubicacionId === null || b.ubicacionId === undefined ? null : Number(b.ubicacionId);
  if (codigo === undefined || !nombre || nombre === undefined || tipo === undefined || marca === undefined || modelo === undefined || procesador === undefined || ram === undefined || almacenamiento === undefined || sistemaOperativo === undefined || tecnologia === undefined || conexion === undefined || resolucion === undefined || capacidad === undefined || direccionIP === undefined || observaciones === undefined || !estado || estado === undefined || fechaCompra === undefined || (ubicacionId !== null && (!Number.isInteger(ubicacionId) || ubicacionId < 1))) return validationError(res);
  try {
    const [result] = await db.query("UPDATE equipos SET Codigo=?, Nombre=?, Tipo=?, Marca=?, Modelo=?, Procesador=?, RAM=?, Almacenamiento=?, SistemaOperativo=?, Tecnologia=?, Conexion=?, Resolucion=?, Color=?, Capacidad=?, DireccionIP=?, Observaciones=?, UbicacionID=?, Estado=?, FechaCompra=? WHERE EquipoID=?", [codigo, nombre, tipo, marca, modelo, procesador, ram, almacenamiento, sistemaOperativo, tecnologia, conexion, resolucion, color, capacidad, direccionIP, observaciones, ubicacionId, estado, fechaCompra, id]);
    if (!result.affectedRows) return res.status(404).json({ error: "Equipo no encontrado." });
    res.json({ message: "Equipo actualizado correctamente." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ya existe un equipo con ese código." });
    if (err.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "La ubicación seleccionada no existe." });
    res.status(500).json({ error: "No se pudo actualizar el equipo." });
  }
});

app.delete("/api/equipos/:id", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "ID de equipo inválido." });
  try {
    const [result] = await db.query("UPDATE equipos SET Estado = 'Retirado' WHERE EquipoID = ? AND Estado <> 'Retirado'", [id]);
    if (!result.affectedRows) {
      const [rows] = await db.query("SELECT EquipoID FROM equipos WHERE EquipoID = ?", [id]);
      if (!rows.length) return res.status(404).json({ error: "Equipo no encontrado." });
      return res.status(409).json({ error: "El equipo ya está retirado." });
    }
    res.json({ message: "Equipo retirado. Se conservan sus mantenimientos históricos." });
  } catch {
    res.status(500).json({ error: "No se pudo retirar el equipo." });
  }
});

app.post("/api/ubicaciones", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const nombre = cleanString(req.body?.nombre, 150, { required: true });
  const descripcion = cleanString(req.body?.descripcion, 500);
  if (!nombre || nombre === undefined || descripcion === undefined) return validationError(res);
  try {
    const [result] = await db.query("INSERT INTO ubicaciones (Nombre, Descripcion) VALUES (?, ?)", [nombre, descripcion]);
    res.status(201).json({ id: result.insertId, message: "Ubicación registrada correctamente." });
  } catch {
    res.status(500).json({ error: "No se pudo registrar la ubicación." });
  }
});


function validEmail(value) {
  return typeof value === "string" && value.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
function parseUserPayload(body, { passwordRequired = false } = {}) {
  const nombre = cleanString(body?.nombre, 120, { required: true });
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const rol = body?.rol;
  const activo = body?.activo === undefined ? true : (body.activo === true || body.activo === 1 || body.activo === "1" || body.activo === "true");
  const password = body?.password;
  if (!nombre || nombre === undefined || !validEmail(email) || !["admin", "usuario"].includes(rol)) return null;
  if (passwordRequired && (typeof password !== "string" || password.length < 12 || password.length > 128)) return null;
  if (!passwordRequired && password !== undefined && password !== "" && (typeof password !== "string" || password.length < 12 || password.length > 128)) return null;
  return { nombre, email, rol, activo: activo ? 1 : 0, password: password || "" };
}

app.get("/api/usuarios", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT UsuarioID AS id, Nombre AS nombre, Email AS email, CASE WHEN LOWER(TRIM(Rol)) IN ('admin','administrador','administrator') THEN 'admin' ELSE 'usuario' END AS rol, Activo AS activo, CreadoEn AS creadoEn FROM usuarios ORDER BY UsuarioID DESC"
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: "No se pudieron consultar los usuarios." });
  }
});

app.post("/api/usuarios", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const user = parseUserPayload(req.body, { passwordRequired: true });
  if (!user) return res.status(400).json({ error: "Revisa nombre, correo, rol y contraseña (12 a 128 caracteres)." });
  try {
    const hash = await bcrypt.hash(user.password, 12);
    const [result] = await db.query(
      "INSERT INTO usuarios (Nombre, Email, PasswordHash, Rol, Activo) VALUES (?, ?, ?, ?, ?)",
      [user.nombre, user.email, hash, user.rol, user.activo]
    );
    res.status(201).json({ id: result.insertId, message: "Usuario creado correctamente." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ya existe un usuario con ese correo." });
    res.status(500).json({ error: "No se pudo crear el usuario." });
  }
});

app.put("/api/usuarios/:id", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  if (!["nombre","email","rol","activo"].every(key => Object.prototype.hasOwnProperty.call(req.body || {},key))) return res.status(400).json({ error: "Envía todos los campos de usuario; la contraseña es opcional." });
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "ID de usuario inválido." });
  const user = parseUserPayload(req.body);
  if (!user) return res.status(400).json({ error: "Revisa nombre, correo y rol. La contraseña nueva debe tener entre 12 y 128 caracteres." });
  try {
    const [existingRows] = await db.query("SELECT UsuarioID, Rol, Activo FROM usuarios WHERE UsuarioID = ? LIMIT 1", [id]);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: "Usuario no encontrado." });
    if (id === Number(req.session.userId) && (user.rol !== "admin" || !user.activo)) {
      return res.status(400).json({ error: "No puedes quitarte tus propios permisos de administrador ni desactivar tu cuenta." });
    }
    const removesActiveAdmin = normalizeRole(existing.Rol) === "admin" && Number(existing.Activo) === 1 && (user.rol !== "admin" || user.activo !== 1);
    if (removesActiveAdmin) {
      const [[count]] = await db.query("SELECT COUNT(*) AS total FROM usuarios WHERE LOWER(TRIM(Rol)) IN ('admin','administrador','administrator') AND Activo = 1 AND UsuarioID <> ?", [id]);
      if (Number(count.total) < 1) return res.status(409).json({ error: "No puedes desactivar o degradar al último administrador activo." });
    }
    if (user.password) {
      const hash = await bcrypt.hash(user.password, 12);
      await db.query("UPDATE usuarios SET Nombre=?, Email=?, PasswordHash=?, Rol=?, Activo=?, SesionVersion=SesionVersion+1 WHERE UsuarioID=?", [user.nombre, user.email, hash, user.rol, user.activo, id]);
    } else {
      await db.query("UPDATE usuarios SET Nombre=?, Email=?, Rol=?, Activo=?, SesionVersion=SesionVersion+1 WHERE UsuarioID=?", [user.nombre, user.email, user.rol, user.activo, id]);
    }
    if (id === Number(req.session.userId)) {
      const [[freshUser]] = await db.query("SELECT SesionVersion FROM usuarios WHERE UsuarioID = ?", [id]);
      req.session = { ...req.session, email: user.email, nombre: user.nombre, role: user.rol, version: Number(freshUser.SesionVersion) };
    }
    res.json({ message: "Usuario actualizado correctamente." });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Ya existe un usuario con ese correo." });
    res.status(500).json({ error: "No se pudo actualizar el usuario." });
  }
});

app.delete("/api/usuarios/:id", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "ID de usuario inválido." });
  if (id === Number(req.session.userId)) return res.status(400).json({ error: "No puedes eliminar tu propia cuenta." });
  try {
    const [rows] = await db.query("SELECT UsuarioID, Rol, Activo FROM usuarios WHERE UsuarioID = ? LIMIT 1", [id]);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: "Usuario no encontrado." });
    if (normalizeRole(user.Rol) === "admin" && Number(user.Activo) === 1) {
      const [[count]] = await db.query("SELECT COUNT(*) AS total FROM usuarios WHERE LOWER(TRIM(Rol)) IN ('admin','administrador','administrator') AND Activo = 1");
      if (Number(count.total) <= 1) return res.status(409).json({ error: "No puedes eliminar al último administrador activo." });
    }
    await db.query("DELETE FROM usuarios WHERE UsuarioID = ?", [id]);
    res.status(204).end();
  } catch {
    res.status(500).json({ error: "No se pudo eliminar el usuario." });
  }
});


function parseId(value) { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : null; }
function nonNegativeNumber(value, integer = false) {
  if (value === "" || value === null || value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000000 || (integer && !Number.isInteger(n))) return undefined;
  return n;
}

app.post("/api/mantenimientos", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const b = req.body || {}, equipo = parseId(b.equipo), tipo = cleanString(b.tipo, 40, { required: true });
  const fecha = validDate(b.fecha), descripcion = cleanString(b.descripcion, 5000), estado = cleanString(b.estado || "Pendiente", 40, { required: true }), tecnico = cleanString(b.tecnico, 150);
  if (!equipo || !["Preventivo","Correctivo","Predictivo","Instalación","Inspección"].includes(tipo) || !fecha || fecha === undefined || descripcion === undefined || !["Pendiente","En proceso","Completado","Cancelado"].includes(estado) || tecnico === undefined || (estado === "Completado" && fecha > managuaToday())) return validationError(res);
  try {
    const [r] = await db.query("INSERT INTO mantenimientos (EquipoID, Tipo, Fecha, Descripcion, Estado, Tecnico) VALUES (?, ?, ?, ?, ?, ?)", [equipo, tipo, fecha, descripcion, estado, tecnico]);
    res.status(201).json({ id: r.insertId, message: "Mantenimiento registrado." });
  } catch (e) { if (e.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "El equipo seleccionado no existe." }); res.status(500).json({ error: "No se pudo registrar el mantenimiento." }); }
});
app.put("/api/mantenimientos/:id", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const id = parseId(req.params.id), b = req.body || {};
  if (!["equipo","tipo","fecha","descripcion","estado","tecnico"].every(key => Object.prototype.hasOwnProperty.call(b,key))) return validationError(res);
  const equipo = parseId(b.equipo), tipo = cleanString(b.tipo, 40, { required: true });
  const fecha = validDate(b.fecha), descripcion = cleanString(b.descripcion, 5000), estado = cleanString(b.estado, 40, { required: true }), tecnico = cleanString(b.tecnico, 150);
  if (!id || !equipo || !["Preventivo","Correctivo","Predictivo","Instalación","Inspección"].includes(tipo) || !fecha || fecha === undefined || descripcion === undefined || !["Pendiente","En proceso","Completado","Cancelado"].includes(estado) || tecnico === undefined || (estado === "Completado" && fecha > managuaToday())) return validationError(res);
  try {
    const [r] = await db.query("UPDATE mantenimientos SET EquipoID=?, Tipo=?, Fecha=?, Descripcion=?, Estado=?, Tecnico=? WHERE MantenimientoID=?", [equipo, tipo, fecha, descripcion, estado, tecnico, id]);
    if (!r.affectedRows) return res.status(404).json({ error: "Mantenimiento no encontrado." });
    res.json({ message: "Mantenimiento actualizado." });
  } catch (e) { if (e.code === "ER_NO_REFERENCED_ROW_2") return res.status(400).json({ error: "El equipo seleccionado no existe." }); res.status(500).json({ error: "No se pudo actualizar el mantenimiento." }); }
});
app.delete("/api/mantenimientos/:id", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "ID de mantenimiento inválido." });
  try {
    const [result] = await db.query("UPDATE mantenimientos SET Estado = 'Cancelado' WHERE MantenimientoID = ? AND Estado <> 'Cancelado'", [id]);
    if (!result.affectedRows) {
      const [rows] = await db.query("SELECT MantenimientoID FROM mantenimientos WHERE MantenimientoID = ?", [id]);
      if (!rows.length) return res.status(404).json({ error: "Mantenimiento no encontrado." });
      return res.status(409).json({ error: "Este mantenimiento ya está cancelado." });
    }
    res.json({ message: "Mantenimiento anulado. El historial se conserva." });
  } catch {
    res.status(500).json({ error: "No se pudo anular el mantenimiento." });
  }
});

app.post("/api/insumos", requireAuth, requireAdmin, csrfProtection, async (req, res) => {
  const b=req.body||{}, nombre=cleanString(b.nombre,180,{required:true}), unidad=cleanString(b.unidad,40), existencia=nonNegativeNumber(b.existencia), minimo=nonNegativeNumber(b.minimo);
  if (!nombre || nombre===undefined || unidad===undefined || existencia===undefined || minimo===undefined) return validationError(res);
  const conn=await db.getConnection(); try { await conn.beginTransaction(); const [r]=await conn.query("INSERT INTO insumos (Nombre, Unidad, Existencia, StockMinimo) VALUES (?,?,?,?)",[nombre,unidad,existencia,minimo]); if(existencia!==0) await conn.query("INSERT INTO movimientos_stock (TipoEntidad,EntidadID,Campo,ValorAnterior,ValorNuevo,UsuarioID,Observacion) VALUES ('insumo',?,'existencia',0,?,?,?)",[r.insertId,existencia,req.session.userId,"Existencia inicial"]); await conn.commit(); res.status(201).json({id:r.insertId,message:"Insumo registrado."}); } catch { await conn.rollback(); res.status(500).json({error:"No se pudo registrar el insumo."}); } finally { conn.release(); }
});
app.put("/api/insumos/:id", requireAuth, requireAdmin, csrfProtection, async (req,res)=>{
  const id=parseId(req.params.id),b=req.body||{},nombre=cleanString(b.nombre,180,{required:true}),unidad=cleanString(b.unidad,40),existencia=nonNegativeNumber(b.existencia),minimo=nonNegativeNumber(b.minimo);
  if(!id||!nombre||nombre===undefined||unidad===undefined||existencia===undefined||minimo===undefined)return validationError(res);
  const conn=await db.getConnection();
  try{
    await conn.beginTransaction();
    const [rows]=await conn.query("SELECT Existencia FROM insumos WHERE InsumoID=? FOR UPDATE",[id]);
    if(!rows.length){await conn.rollback();return res.status(404).json({error:"Insumo no encontrado."});}
    const previous=Number(rows[0].Existencia);
    await conn.query("UPDATE insumos SET Nombre=?,Unidad=?,Existencia=?,StockMinimo=? WHERE InsumoID=?",[nombre,unidad,existencia,minimo,id]);
    if(previous!==existencia) await conn.query("INSERT INTO movimientos_stock (TipoEntidad,EntidadID,Campo,ValorAnterior,ValorNuevo,UsuarioID,Observacion) VALUES ('insumo',?,'existencia',?,?,?,?)",[id,previous,existencia,req.session.userId,"Ajuste de existencia"]);
    await conn.commit();res.json({message:"Insumo actualizado; el cambio de existencia quedó auditado."});
  }catch{await conn.rollback();res.status(500).json({error:"No se pudo actualizar el insumo."});}
  finally{conn.release();}
});
app.delete("/api/insumos/:id", requireAuth, requireAdmin, csrfProtection, async(req,res)=>{
  const id=parseId(req.params.id);if(!id)return res.status(400).json({error:"ID inválido."});
  try{const [r]=await db.query("DELETE FROM insumos WHERE InsumoID=?",[id]);if(!r.affectedRows)return res.status(404).json({error:"Insumo no encontrado."});res.status(204).end();}
  catch{res.status(409).json({error:"No se puede eliminar: el insumo tiene consumos registrados."});}
});

app.post("/api/repuestos", requireAuth, requireAdmin, csrfProtection, async(req,res)=>{
  const b=req.body||{},codigo=cleanString(b.codigo,80),nombre=cleanString(b.nombre,180,{required:true}),existencia=nonNegativeNumber(b.existencia,true),danados=nonNegativeNumber(b.danados,true),minimo=nonNegativeNumber(b.minimo,true);
  if(codigo===undefined||!nombre||nombre===undefined||existencia===undefined||danados===undefined||minimo===undefined)return validationError(res);
  const conn=await db.getConnection();try{await conn.beginTransaction();if(codigo){const [dupes]=await conn.query("SELECT RepuestoID FROM repuestos WHERE Codigo=? LIMIT 1",[codigo]);if(dupes.length){await conn.rollback();return res.status(409).json({error:"Ya existe un repuesto con ese código."});}}const [r]=await conn.query("INSERT INTO repuestos (Codigo,Nombre,ExistenciaBuena,ExistenciaDanada,StockMinimo) VALUES (?,?,?,?,?)",[codigo,nombre,existencia,danados,minimo]);if(existencia!==0)await conn.query("INSERT INTO movimientos_stock (TipoEntidad,EntidadID,Campo,ValorAnterior,ValorNuevo,UsuarioID,Observacion) VALUES ('repuesto',?,'existencia_buena',0,?,?,?)",[r.insertId,existencia,req.session.userId,"Existencia buena inicial"]);if(danados!==0)await conn.query("INSERT INTO movimientos_stock (TipoEntidad,EntidadID,Campo,ValorAnterior,ValorNuevo,UsuarioID,Observacion) VALUES ('repuesto',?,'existencia_danada',0,?,?,?)",[r.insertId,danados,req.session.userId,"Existencia dañada inicial"]);await conn.commit();res.status(201).json({id:r.insertId,message:"Repuesto registrado."});}catch{await conn.rollback();res.status(500).json({error:"No se pudo registrar el repuesto."});}finally{conn.release();}
});
app.put("/api/repuestos/:id", requireAuth, requireAdmin, csrfProtection, async(req,res)=>{
  const id=parseId(req.params.id),b=req.body||{},codigo=cleanString(b.codigo,80),nombre=cleanString(b.nombre,180,{required:true}),existencia=nonNegativeNumber(b.existencia,true),danados=nonNegativeNumber(b.danados,true),minimo=nonNegativeNumber(b.minimo,true);
  if(!id||codigo===undefined||!nombre||nombre===undefined||existencia===undefined||danados===undefined||minimo===undefined)return validationError(res);
  const conn=await db.getConnection();
  try{
    await conn.beginTransaction();
    if(codigo){const [dupes]=await conn.query("SELECT RepuestoID FROM repuestos WHERE Codigo=? AND RepuestoID<>? LIMIT 1",[codigo,id]);if(dupes.length){await conn.rollback();return res.status(409).json({error:"Ya existe otro repuesto con ese código."});}}
    const [rows]=await conn.query("SELECT ExistenciaBuena,ExistenciaDanada FROM repuestos WHERE RepuestoID=? FOR UPDATE",[id]);
    if(!rows.length){await conn.rollback();return res.status(404).json({error:"Repuesto no encontrado."});}
    const oldGood=Number(rows[0].ExistenciaBuena),oldDamaged=Number(rows[0].ExistenciaDanada);
    await conn.query("UPDATE repuestos SET Codigo=?,Nombre=?,ExistenciaBuena=?,ExistenciaDanada=?,StockMinimo=? WHERE RepuestoID=?",[codigo,nombre,existencia,danados,minimo,id]);
    if(oldGood!==existencia) await conn.query("INSERT INTO movimientos_stock (TipoEntidad,EntidadID,Campo,ValorAnterior,ValorNuevo,UsuarioID,Observacion) VALUES ('repuesto',?,'existencia_buena',?,?,?,?)",[id,oldGood,existencia,req.session.userId,"Ajuste de existencia buena"]);
    if(oldDamaged!==danados) await conn.query("INSERT INTO movimientos_stock (TipoEntidad,EntidadID,Campo,ValorAnterior,ValorNuevo,UsuarioID,Observacion) VALUES ('repuesto',?,'existencia_danada',?,?,?,?)",[id,oldDamaged,danados,req.session.userId,"Ajuste de existencia dañada"]);
    await conn.commit();res.json({message:"Repuesto actualizado; los cambios de existencia quedaron auditados."});
  }catch{await conn.rollback();res.status(500).json({error:"No se pudo actualizar el repuesto."});}
  finally{conn.release();}
});
app.delete("/api/repuestos/:id", requireAuth, requireAdmin, csrfProtection, async(req,res)=>{
  const id=parseId(req.params.id);if(!id)return res.status(400).json({error:"ID inválido."});
  try{const [r]=await db.query("DELETE FROM repuestos WHERE RepuestoID=?",[id]);if(!r.affectedRows)return res.status(404).json({error:"Repuesto no encontrado."});res.status(204).end();}
  catch{res.status(409).json({error:"No se puede eliminar: tiene movimientos registrados."});}
});

app.put("/api/ubicaciones/:id", requireAuth, requireAdmin, csrfProtection, async(req,res)=>{
  const id=parseId(req.params.id),nombre=cleanString(req.body?.nombre,150,{required:true}),descripcion=cleanString(req.body?.descripcion,500);
  if(!id||!nombre||nombre===undefined||descripcion===undefined)return validationError(res);
  try{const [r]=await db.query("UPDATE ubicaciones SET Nombre=?,Descripcion=? WHERE UbicacionID=?",[nombre,descripcion,id]);if(!r.affectedRows)return res.status(404).json({error:"Ubicación no encontrada."});res.json({message:"Ubicación actualizada."});}
  catch{res.status(500).json({error:"No se pudo actualizar la ubicación."});}
});
app.delete("/api/ubicaciones/:id", requireAuth, requireAdmin, csrfProtection, async(req,res)=>{
  const id=parseId(req.params.id);if(!id)return res.status(400).json({error:"ID inválido."});
  try{const [r]=await db.query("DELETE FROM ubicaciones WHERE UbicacionID=?",[id]);if(!r.affectedRows)return res.status(404).json({error:"Ubicación no encontrada."});res.status(204).end();}
  catch{res.status(409).json({error:"No se pudo eliminar la ubicación."});}
});

app.use("/api", (_req, res) => res.status(404).json({ error: "Endpoint no encontrado." }));
app.use("/api", (err, _req, res, _next) => {
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "La solicitud supera el tamaño máximo permitido de 20 KB." });
  if (err instanceof SyntaxError && "body" in err) return res.status(400).json({ error: "JSON inválido." });
  res.status(500).json({ error: "Error interno del servidor." });
});
app.use(express.static(path.join(__dirname, "../../client"), { dotfiles: "deny", index: false, maxAge: production ? "1h" : 0 }));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "../../client/index.html")));
app.get("*", (_req, res) => res.status(404).sendFile(path.join(__dirname, "../../client/404.html")));

const port = process.env.PORT || 3000;
initialize().then(() => {
  const server = app.listen(port, "0.0.0.0", () => console.log("ManteniMax escuchando en puerto " + port));
  // Mantener conexiones keep-alive abiertas el tiempo suficiente para el proxy de Render.
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 120000;
}).catch((err) => {
  console.error("No se pudo inicializar ManteniMax:", err.message);
  process.exit(1);
});
