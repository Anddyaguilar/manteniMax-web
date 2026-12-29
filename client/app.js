const titles = { dashboard: "Resumen general", equipos: "Equipos", mantenimientos: "Mantenimientos", insumos: "Insumos", repuestos: "Repuestos", ubicaciones: "Ubicaciones", reportes: "Reportes" };
const columns = {
  equipos: [["id","ID"],["codigo","Código"],["nombre","Nombre"],["tipo","Tipo"],["marca","Marca"],["modelo","Modelo"],["ubicacion","Ubicación"],["estado","Estado"]],
  mantenimientos: [["id","ID"],["equipo","Equipo"],["tipo","Tipo"],["fecha","Fecha"],["estado","Estado"],["tecnico","Técnico"]],
  insumos: [["id","ID"],["nombre","Nombre"],["existencia","Existencia"],["minimo","Mínimo"],["unidad","Unidad"]],
  repuestos: [["id","ID"],["codigo","Código"],["nombre","Nombre"],["existencia","Existencia buena"],["danados","Existencia dañada"],["minimo","Stock mínimo"]],
  ubicaciones: [["id","ID"],["nombre","Nombre"],["descripcion","Descripción"]],
  reportes: [["indicador","Indicador"],["valor","Valor"]],
  dashboard: [["modulo","Módulo"],["registros","Registros"],["estado","Estado"]]
};
let active = "dashboard";
let csrfToken = "";
let currentUser = null;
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
  $("welcome-user").textContent = user?.nombre ? "Sesión iniciada: " + user.nombre + (user.rol === "admin" ? " · Administrador" : "") : "";
}
function renderRows(rows, defs) {
  const head = $("table-head");
  const body = $("table-body");
  head.replaceChildren();
  body.replaceChildren();
  const trh = document.createElement("tr");
  defs.forEach(([, label]) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    trh.append(th);
  });
  head.append(trh);
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = defs.length;
    td.className = "empty";
    td.textContent = "No hay registros para mostrar todavía.";
    tr.append(td);
    body.append(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    defs.forEach(([key]) => {
      const td = document.createElement("td");
      const value = row[key];
      td.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
      tr.append(td);
    });
    body.append(tr);
  }
}
async function loadLocations() {
  const locations = await request("/api/ubicaciones");
  const select = $("equipment-location");
  select.replaceChildren();
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "Sin ubicación";
  select.append(blank);
  for (const loc of locations) {
    const option = document.createElement("option");
    option.value = String(loc.id);
    option.textContent = loc.nombre;
    select.append(option);
  }
}
async function load() {
  $("notice").textContent = "Cargando datos…";
  try {
    const d = await request("/api/dashboard");
    $("m-equipos").textContent = d.equipos;
    $("m-mantenimientos").textContent = d.mantenimientos;
    $("m-insumos").textContent = d.insumos;
    $("m-alertas").textContent = d.alertas;
    if (active === "dashboard") {
      const rows = [
        { modulo: "Equipos", registros: d.equipos, estado: "Disponible" },
        { modulo: "Mantenimientos", registros: d.mantenimientos, estado: "Disponible" },
        { modulo: "Insumos", registros: d.insumos, estado: "Disponible" },
        { modulo: "Repuestos", registros: d.repuestos, estado: "Disponible" },
        { modulo: "Ubicaciones", registros: d.ubicaciones, estado: "Disponible" }
      ];
      renderRows(rows, columns.dashboard);
    } else if (active === "reportes") {
      renderRows([
        { indicador: "Equipos registrados", valor: d.equipos },
        { indicador: "Mantenimientos", valor: d.mantenimientos },
        { indicador: "Insumos", valor: d.insumos },
        { indicador: "Repuestos", valor: d.repuestos },
        { indicador: "Alertas de stock", valor: d.alertas }
      ], columns.reportes);
    } else {
      const result = await request("/api/" + active);
      renderRows(result, columns[active]);
    }
    $("notice").textContent = "Información cargada correctamente.";
  } catch (error) {
    $("notice").textContent = error.message;
    renderRows([], columns[active] || columns.dashboard);
  }
  $("add-equipment").hidden = active !== "equipos";
}
async function startSession() {
  try {
    const result = await request("/api/auth/me");
    csrfToken = result.csrfToken;
    showApp(result.user);
    await load();
  } catch {
    showLogin();
  }
}

$("login-form").addEventListener("submit", async event => {
  event.preventDefault();
  $("login-error").textContent = "";
  const email = $("login-email").value.trim();
  const password = $("login-password").value;
  try {
    const result = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    csrfToken = result.csrfToken;
    showApp(result.user);
    $("login-form").reset();
    active = "dashboard";
    document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === active));
    $("page-title").textContent = titles[active];
    $("table-title").textContent = "Actividad del sistema";
    await load();
  } catch (error) {
    $("login-error").textContent = error.message;
  }
});
$("logout").addEventListener("click", async () => {
  try { await request("/api/auth/logout", { method: "POST" }); } catch { /* La sesión se cerrará también al expirar. */ }
  showLogin("Has cerrado la sesión.");
});
document.querySelectorAll(".nav").forEach(btn => btn.addEventListener("click", async () => {
  document.querySelectorAll(".nav").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  active = btn.dataset.view;
  $("page-title").textContent = titles[active];
  $("table-title").textContent = active === "dashboard" ? "Actividad del sistema" : titles[active];
  $("equipment-form").hidden = true;
  if (active === "equipos") {
    try { await loadLocations(); } catch (error) { $("notice").textContent = error.message; }
  }
  await load();
}));
$("refresh").addEventListener("click", load);
$("add-equipment").addEventListener("click", async () => {
  $("equipment-error").textContent = "";
  $("equipment-form").hidden = false;
  try { await loadLocations(); } catch (error) { $("equipment-error").textContent = error.message; }
  $("equipment-form").elements.nombre.focus();
});
$("cancel-equipment").addEventListener("click", () => {
  $("equipment-form").reset();
  $("equipment-form").hidden = true;
  $("equipment-error").textContent = "";
});
$("equipment-form").addEventListener("submit", async event => {
  event.preventDefault();
  $("equipment-error").textContent = "";
  const form = new FormData(event.currentTarget);
  const data = Object.fromEntries(form.entries());
  data.ubicacionId = data.ubicacionId || null;
  for (const key of ["codigo","nombre","tipo","marca","modelo","numeroSerie","estado"]) data[key] = String(data[key] || "").trim();
  try {
    await request("/api/equipos", { method: "POST", body: JSON.stringify(data) });
    $("equipment-form").reset();
    $("equipment-form").hidden = true;
    $("notice").textContent = "Equipo registrado correctamente.";
    await load();
  } catch (error) {
    $("equipment-error").textContent = error.message;
  }
});

startSession();
