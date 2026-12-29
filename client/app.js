const titles = { dashboard: "Resumen general", equipos: "Equipos", mantenimientos: "Mantenimientos", insumos: "Insumos", repuestos: "Repuestos", ubicaciones: "Ubicaciones", reportes: "Reportes", usuarios: "Usuarios" };
const columns = {
  equipos: [["id","ID"],["codigo","Código"],["nombre","Nombre"],["tipo","Tipo"],["marca","Marca"],["modelo","Modelo"],["ubicacion","Ubicación"],["estado","Estado"]],
  mantenimientos: [["id","ID"],["equipo","Equipo"],["tipo","Tipo"],["fecha","Fecha"],["estado","Estado"],["tecnico","Técnico"]],
  insumos: [["id","ID"],["nombre","Nombre"],["existencia","Existencia"],["minimo","Mínimo"],["unidad","Unidad"]],
  repuestos: [["id","ID"],["codigo","Código"],["nombre","Nombre"],["existencia","Existencia buena"],["danados","Existencia dañada"],["minimo","Stock mínimo"]],
  ubicaciones: [["id","ID"],["nombre","Nombre"],["descripcion","Descripción"]],
  reportes: [["indicador","Indicador"],["valor","Valor"]],
  dashboard: [["modulo","Módulo"],["registros","Registros"],["estado","Estado"]],
  usuarios: [["id","ID"],["nombre","Nombre"],["email","Correo"],["rol","Rol"],["activo","Estado"],["creadoEn","Creado"]]
};
let active = "dashboard";
let csrfToken = "";
let currentUser = null;
let equipmentCache = [];
let usersCache = [];
let editingEquipmentId = null;
let editingUserId = null;
const $ = id => document.getElementById(id);

async function request(url, options = {}) {
  const headers = { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  if (options.method && !["GET","HEAD"].includes(options.method.toUpperCase()) && csrfToken) headers["X-CSRF-Token"] = csrfToken;
  const response = await fetch(url, { credentials: "same-origin", ...options, headers });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && url !== "/api/auth/login") {
    showLogin("Tu sesión expiró. Inicia sesión de nuevo.");
    throw new Error("Sesión expirada.");
  }
  if (!response.ok) throw new Error(data.error || "La operación no pudo completarse.");
  return data;
}
function showLogin(message = "") {
  $("app-shell").hidden = true;
  $("login-screen").hidden = false;
  $("login-error").textContent = message;
  $("login-password").value = "";
  currentUser = null;
  csrfToken = "";
}
function showApp(user) {
  currentUser = user;
  $("login-screen").hidden = true;
  $("app-shell").hidden = false;
  $("welcome-user").textContent = user?.nombre ? "Sesión iniciada: " + user.nombre + (user.rol === "admin" ? " · Administrador" : " · Usuario") : "";
  document.querySelectorAll(".admin-only").forEach(el => { el.hidden = user?.rol !== "admin"; });
}
function cellValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean" || value === 0 || value === 1) {
    if (value === true || value === 1) return "Activo";
    if (value === false || value === 0) return "Inactivo";
  }
  return String(value);
}
function renderRows(rows, defs, module = active) {
  const head = $("table-head"), body = $("table-body");
  head.replaceChildren(); body.replaceChildren();
  const trh = document.createElement("tr");
  defs.forEach(([, label]) => { const th = document.createElement("th"); th.scope = "col"; th.textContent = label; trh.append(th); });
  if (module === "equipos") {
    const th = document.createElement("th"); th.textContent = "Acciones"; trh.append(th);
  }
  if (module === "usuarios" && currentUser?.rol === "admin") {
    const th = document.createElement("th"); th.textContent = "Acciones"; trh.append(th);
  }
  head.append(trh);
  if (!rows.length) {
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = defs.length + (module === "equipos" || module === "usuarios" ? 1 : 0);
    td.className = "empty"; td.textContent = "No hay registros para mostrar todavía."; tr.append(td); body.append(tr); return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    defs.forEach(([key]) => {
      const td = document.createElement("td");
      let value = row[key];
      if (module === "usuarios" && key === "activo") value = Number(value) === 1 ? "Activo" : "Inactivo";
      if (module === "usuarios" && key === "rol") value = value === "admin" ? "Administrador" : "Usuario común";
      td.textContent = cellValue(value); tr.append(td);
    });
    if (module === "equipos") {
      const td = document.createElement("td"), wrap = document.createElement("div"); wrap.className = "row-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "button secondary small"; edit.textContent = "Editar";
      edit.addEventListener("click", () => openEquipmentEdit(row.id)); wrap.append(edit);
      if (currentUser?.rol === "admin") {
        const del = document.createElement("button"); del.type = "button"; del.className = "button danger small"; del.textContent = "Eliminar";
        del.addEventListener("click", () => deleteEquipment(row.id)); wrap.append(del);
      }
      td.append(wrap); tr.append(td);
    }
    if (module === "usuarios" && currentUser?.rol === "admin") {
      const td = document.createElement("td"), wrap = document.createElement("div"); wrap.className = "row-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "button secondary small"; edit.textContent = "Editar";
      edit.addEventListener("click", () => openUserEdit(row.id)); wrap.append(edit);
      const del = document.createElement("button"); del.type = "button"; del.className = "button danger small"; del.textContent = "Eliminar";
      del.disabled = Number(row.id) === Number(currentUser.id);
      del.addEventListener("click", () => deleteUser(row.id)); wrap.append(del);
      td.append(wrap); tr.append(td);
    }
    body.append(tr);
  }
}
async function loadLocations() {
  const locations = await request("/api/ubicaciones");
  const select = $("equipment-location"); select.replaceChildren();
  const blank = document.createElement("option"); blank.value = ""; blank.textContent = "Sin ubicación"; select.append(blank);
  for (const loc of locations) { const option = document.createElement("option"); option.value = String(loc.id); option.textContent = loc.nombre; select.append(option); }
}
async function load() {
  $("notice").textContent = "Cargando datos…";
  $("add-equipment").hidden = active !== "equipos";
  $("add-user").hidden = active !== "usuarios" || currentUser?.rol !== "admin";
  try {
    if (active === "usuarios") {
      usersCache = await request("/api/usuarios");
      renderRows(usersCache, columns.usuarios, "usuarios");
    } else {
      const d = await request("/api/dashboard");
      $("m-equipos").textContent = d.equipos; $("m-mantenimientos").textContent = d.mantenimientos;
      $("m-insumos").textContent = d.insumos; $("m-alertas").textContent = d.alertas;
      if (active === "dashboard") {
        renderRows([
          { modulo: "Equipos", registros: d.equipos, estado: "Disponible" },
          { modulo: "Mantenimientos", registros: d.mantenimientos, estado: "Disponible" },
          { modulo: "Insumos", registros: d.insumos, estado: "Disponible" },
          { modulo: "Repuestos", registros: d.repuestos, estado: "Disponible" },
          { modulo: "Ubicaciones", registros: d.ubicaciones, estado: "Disponible" }
        ], columns.dashboard);
      } else if (active === "reportes") {
        renderRows([
          { indicador: "Equipos registrados", valor: d.equipos }, { indicador: "Mantenimientos", valor: d.mantenimientos },
          { indicador: "Insumos", valor: d.insumos }, { indicador: "Repuestos", valor: d.repuestos }, { indicador: "Alertas de stock", valor: d.alertas }
        ], columns.reportes);
      } else {
        const result = await request("/api/" + active);
        if (active === "equipos") equipmentCache = result;
        renderRows(result, columns[active], active);
      }
    }
    $("notice").textContent = "Información cargada correctamente.";
  } catch (error) {
    $("notice").textContent = error.message;
    renderRows([], columns[active] || columns.dashboard, active);
  }
}
async function startSession() {
  try { const result = await request("/api/auth/me"); csrfToken = result.csrfToken; showApp(result.user); await load(); }
  catch { showLogin(); }
}
function hideEquipmentForm() { $("equipment-form").reset(); $("equipment-form").hidden = true; $("equipment-error").textContent = ""; editingEquipmentId = null; $("equipment-form-title").textContent = "Registrar equipo"; }
async function openEquipmentEdit(id) {
  const row = equipmentCache.find(item => Number(item.id) === Number(id));
  if (!row) return;
  editingEquipmentId = Number(id);
  const form = $("equipment-form");
  form.elements.codigo.value = row.codigo || ""; form.elements.nombre.value = row.nombre || "";
  form.elements.tipo.value = row.tipo || ""; form.elements.marca.value = row.marca || "";
  form.elements.modelo.value = row.modelo || ""; form.elements.numeroSerie.value = row.numeroSerie || "";
  form.elements.estado.value = row.estado || "Activo"; form.elements.fechaCompra.value = row.fechaCompra ? String(row.fechaCompra).slice(0,10) : "";
  try { await loadLocations(); form.elements.ubicacionId.value = row.ubicacionId ? String(row.ubicacionId) : ""; }
  catch (error) { $("equipment-error").textContent = error.message; }
  $("equipment-form-title").textContent = "Editar equipo #" + id; $("equipment-error").textContent = "";
  form.hidden = false; form.elements.nombre.focus(); form.scrollIntoView({ behavior: "smooth", block: "start" });
}
async function deleteEquipment(id) {
  if (!confirm("¿Eliminar el equipo #" + id + "? Esta acción no se puede deshacer.")) return;
  try { await request("/api/equipos/" + id, { method: "DELETE" }); $("notice").textContent = "Equipo eliminado."; await load(); }
  catch (error) { $("notice").textContent = error.message; }
}
function hideUserForm() { $("user-form").reset(); $("user-form").hidden = true; $("user-error").textContent = ""; editingUserId = null; $("user-form-title").textContent = "Registrar usuario"; $("user-password-help").textContent = "La contraseña debe tener entre 12 y 128 caracteres."; $("user-form").elements.password.required = true; }
function openUserCreate() {
  hideUserForm(); $("equipment-form").hidden = true;
  $("user-form-title").textContent = "Registrar usuario"; $("user-form").elements.password.required = true;
  $("user-password-help").textContent = "Contraseña obligatoria: entre 12 y 128 caracteres.";
  $("user-form").hidden = false; $("user-form").scrollIntoView({ behavior: "smooth", block: "start" });
}
function openUserEdit(id) {
  const row = usersCache.find(item => Number(item.id) === Number(id)); if (!row) return;
  hideUserForm(); $("equipment-form").hidden = true; editingUserId = Number(id);
  const form = $("user-form"); form.elements.id.value = row.id; form.elements.nombre.value = row.nombre;
  form.elements.email.value = row.email; form.elements.rol.value = row.rol; form.elements.activo.value = String(Number(row.activo) ? 1 : 0);
  form.elements.password.value = ""; form.elements.password.required = false;
  $("user-form-title").textContent = "Editar usuario #" + id;
  $("user-password-help").textContent = "Deja la contraseña vacía para conservar la actual. Si la cambias, usa entre 12 y 128 caracteres.";
  form.hidden = false; form.scrollIntoView({ behavior: "smooth", block: "start" });
}
async function deleteUser(id) {
  const row = usersCache.find(item => Number(item.id) === Number(id));
  if (!row || Number(id) === Number(currentUser.id)) return;
  if (!confirm("¿Eliminar la cuenta de " + row.nombre + " (" + row.email + ")? Esta acción no se puede deshacer.")) return;
  try { await request("/api/usuarios/" + id, { method: "DELETE" }); $("notice").textContent = "Usuario eliminado."; await load(); }
  catch (error) { $("notice").textContent = error.message; }
}

$("login-form").addEventListener("submit", async event => {
  event.preventDefault(); $("login-error").textContent = "";
  const email = $("login-email").value.trim(), password = $("login-password").value;
  try {
    const result = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    csrfToken = result.csrfToken; showApp(result.user); $("login-form").reset(); active = "dashboard";
    document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === active));
    $("page-title").textContent = titles[active]; $("table-title").textContent = "Actividad del sistema"; await load();
  } catch (error) { $("login-error").textContent = error.message; }
});
$("logout").addEventListener("click", async () => {
  try { await request("/api/auth/logout", { method: "POST" }); } catch { /* Se limpia la vista local aunque la sesión ya haya expirado. */ }
  showLogin("Has cerrado la sesión.");
});
document.querySelectorAll(".nav").forEach(btn => btn.addEventListener("click", async () => {
  active = btn.dataset.view;
  if (active === "usuarios" && currentUser?.rol !== "admin") { active = "dashboard"; $("notice").textContent = "No tienes permiso para gestionar usuarios."; }
  document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === active));
  $("page-title").textContent = titles[active]; $("table-title").textContent = active === "dashboard" ? "Actividad del sistema" : titles[active];
  $("equipment-form").hidden = true; $("user-form").hidden = true;
  if (active === "equipos") { try { await loadLocations(); } catch (error) { $("notice").textContent = error.message; } }
  await load();
}));
$("refresh").addEventListener("click", load);
$("add-equipment").addEventListener("click", async () => {
  hideEquipmentForm(); $("user-form").hidden = true;
  try { await loadLocations(); } catch (error) { $("equipment-error").textContent = error.message; }
  $("equipment-form").hidden = false; $("equipment-form").elements.nombre.focus();
});
$("cancel-equipment").addEventListener("click", hideEquipmentForm);
$("equipment-form").addEventListener("submit", async event => {
  event.preventDefault(); $("equipment-error").textContent = "";
  const form = new FormData(event.currentTarget), data = Object.fromEntries(form.entries());
  data.ubicacionId = data.ubicacionId || null;
  for (const key of ["codigo","nombre","tipo","marca","modelo","numeroSerie","estado"]) data[key] = String(data[key] || "").trim();
  try {
    const editing = editingEquipmentId;
    await request(editing ? "/api/equipos/" + editing : "/api/equipos", { method: editing ? "PUT" : "POST", body: JSON.stringify(data) });
    hideEquipmentForm(); $("notice").textContent = editing ? "Equipo actualizado correctamente." : "Equipo registrado correctamente."; await load();
  } catch (error) { $("equipment-error").textContent = error.message; }
});
$("add-user").addEventListener("click", openUserCreate);
$("cancel-user").addEventListener("click", hideUserForm);
$("user-form").addEventListener("submit", async event => {
  event.preventDefault(); $("user-error").textContent = "";
  const form = new FormData(event.currentTarget);
  const data = { nombre: String(form.get("nombre") || "").trim(), email: String(form.get("email") || "").trim(),
    rol: form.get("rol"), activo: form.get("activo") === "1", password: String(form.get("password") || "") };
  if (!editingUserId && (data.password.length < 12 || data.password.length > 128)) { $("user-error").textContent = "La contraseña debe tener entre 12 y 128 caracteres."; return; }
  if (editingUserId && data.password && (data.password.length < 12 || data.password.length > 128)) { $("user-error").textContent = "La nueva contraseña debe tener entre 12 y 128 caracteres."; return; }
  try {
    const id = editingUserId;
    await request(id ? "/api/usuarios/" + id : "/api/usuarios", { method: id ? "PUT" : "POST", body: JSON.stringify(data) });
    hideUserForm(); $("notice").textContent = id ? "Usuario actualizado correctamente." : "Usuario creado correctamente.";
    if (id && Number(id) === Number(currentUser.id)) {
      currentUser.nombre = data.nombre; currentUser.email = data.email; currentUser.rol = data.rol;
      showApp(currentUser);
      if (data.rol !== "admin") { active = "dashboard"; $("page-title").textContent = titles[active]; }
    }
    await load();
  } catch (error) { $("user-error").textContent = error.message; }
});

startSession();
