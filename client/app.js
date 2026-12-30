const titles = { dashboard: "Resumen general", equipos: "Equipos", mantenimientos: "Mantenimientos", insumos: "Insumos", repuestos: "Repuestos", ubicaciones: "Ubicaciones", reportes: "Reportes", usuarios: "Usuarios" };
const columns = {
  equipos: [["id","ID"],["codigo","Código"],["nombre","Nombre"],["tipo","Tipo"],["marca","Marca"],["modelo","Modelo"],["procesador","Procesador"],["ram","RAM"],["almacenamiento","Almacenamiento"],["sistemaOperativo","Sistema operativo"],["tecnologia","Tecnología"],["conexion","Conexión"],["ubicacion","Ubicación"],["estado","Estado"]],
  mantenimientos: [["id","ID"],["equipoNombre","Equipo"],["tipo","Tipo"],["fecha","Fecha del registro"],["estado","Estado"],["tecnico","Técnico"],["ultimoMantenimiento","Último completado"],["proximoMantenimiento","Próximo (6 meses)"]],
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
let reportRowsCache = [];
let editingEquipmentId = null;
let editingUserId = null;
let loadSequence = 0;
const $ = id => document.getElementById(id);

const iconPaths = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  equipos: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mantenimientos: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.8-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.8-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.8 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/>',
  insumos: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16"/><path d="M2 5h.01M2 10h.01M2 15h.01M2 20h.01"/>',
  repuestos: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  ubicaciones: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  reportes: '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-6"/>',
  usuarios: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.6V20"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 10v6M14 10v6"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 19v2h16v-2"/>',
  save: '<path d="M5 3h12l4 4v14H3V3h2Z"/><path d="M7 3v6h10V3M7 21v-7h10v7"/>',
  x: '<path d="m18 6-12 12M6 6l12 12"/>'
};
function makeIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "18"); svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = iconPaths[name] || iconPaths.dashboard;
  return svg;
}
function setButtonIcon(button, name, label, iconOnly = false) {
  if (!button) return;
  button.replaceChildren(makeIcon(name));
  if (!iconOnly) {
    const span = document.createElement("span"); span.textContent = label;
    button.append(span); button.classList.add("with-icon");
  } else {
    button.setAttribute("aria-label", label); button.title = label; button.classList.add("icon-button");
  }
}
function applyInterfaceIcons() {
  document.querySelectorAll(".nav[data-view]").forEach(button => {
    const span = button.querySelector("span");
    if (!span) return;
    const name = button.dataset.view === "dashboard" ? "dashboard" : button.dataset.view;
    const oldIcon = button.querySelector("svg");
    if (!oldIcon) { button.insertBefore(makeIcon(name), span); button.classList.add("nav-icon"); }
    [...button.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => node.remove());
  });
  setButtonIcon($("logout"), "logout", "Cerrar sesión");
  setButtonIcon($("refresh"), "refresh", "Actualizar");
  setButtonIcon($("add-equipment"), "plus", "Agregar equipo");
  setButtonIcon($("add-record"), "plus", "Agregar registro");
  setButtonIcon($("add-user"), "plus", "Agregar usuario");
  setButtonIcon($("enable-notifications"), "bell", "Activar notificaciones");
  setButtonIcon($("export-report"), "download", "Exportar CSV");
  setButtonIcon($("cancel-equipment"), "x", "Cancelar");
  setButtonIcon($("cancel-record"), "x", "Cancelar");
  setButtonIcon($("cancel-user"), "x", "Cancelar");
}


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
function isAdmin(user = currentUser) { return ["admin", "administrador", "administrator"].includes(String(user?.rol || "").trim().toLowerCase()); }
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
  $("welcome-user").textContent = user?.nombre ? "Sesión iniciada: " + user.nombre + (isAdmin(user) ? " · Administrador" : " · Usuario") : "";
  document.querySelectorAll(".admin-only").forEach(el => { el.hidden = !isAdmin(user); });
}
function managuaDate() { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Managua", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(x => [x.type, x.value])); return p.year + "-" + p.month + "-" + p.day; }
function formatShortDate(value) {
  if (value === null || value === undefined || value === "") return value;
  const text = String(value);
  const dateMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);
  if (!dateMatch) return value;
  return dateMatch[3] + "/" + dateMatch[2] + "/" + dateMatch[1];
}
function formatDatesInText(value) {
  return String(value).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, year, month, day) => day + "/" + month + "/" + year);
}
function cellValue(value, key) {
  if (value === null || value === undefined || value === "") return "—";
  const dateFields = ["fecha","fechaCompra","creadoEn","ultimoMantenimiento","proximoMantenimiento"];
  if (dateFields.includes(key)) return formatShortDate(value);
  return typeof value === "string" ? formatDatesInText(value) : String(value);
}
function renderRows(rows, defs, module = active) {
  const head = $("table-head"), body = $("table-body");
  head.replaceChildren(); body.replaceChildren();
  const trh = document.createElement("tr");
  defs.forEach(([, label]) => { const th = document.createElement("th"); th.scope = "col"; th.textContent = label; trh.append(th); });
  if (module === "equipos" && isAdmin()) {
    const th = document.createElement("th"); th.textContent = "Acciones"; trh.append(th);
  }
  if (["mantenimientos","insumos","repuestos","ubicaciones"].includes(module) && isAdmin()) { const th = document.createElement("th"); th.textContent = "Acciones"; trh.append(th); }
  if (module === "usuarios" && isAdmin()) {
    const th = document.createElement("th"); th.textContent = "Acciones"; trh.append(th);
  }
  head.append(trh);
  if (!rows.length) {
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = defs.length + (module === "equipos" || module === "usuarios" || ["mantenimientos","insumos","repuestos","ubicaciones"].includes(module) ? 1 : 0);
    td.className = "empty"; td.textContent = "No hay registros para mostrar todavía."; tr.append(td); body.append(tr); return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    defs.forEach(([key]) => {
      const td = document.createElement("td");
      let value = row[key];
      if (module === "usuarios" && key === "activo") value = Number(value) === 1 ? "Activo" : "Inactivo";
      if (module === "usuarios" && key === "rol") value = ["admin","administrador","administrator"].includes(String(value).trim().toLowerCase()) ? "Administrador" : "Usuario común";
      td.textContent = cellValue(value, key); tr.append(td);
    });
    if (module === "equipos" && isAdmin()) {
      const td = document.createElement("td"), wrap = document.createElement("div"); wrap.className = "row-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "button secondary small"; setButtonIcon(edit, "edit", "Editar", true);
      edit.addEventListener("click", () => openEquipmentEdit(row.id)); wrap.append(edit);
      if (isAdmin()) {
        const del = document.createElement("button"); del.type = "button"; del.className = "button danger small"; setButtonIcon(del, "trash", "Eliminar", true);
        del.addEventListener("click", () => deleteEquipment(row.id)); wrap.append(del);
      }
      td.append(wrap); tr.append(td);
    }
    if (["mantenimientos","insumos","repuestos","ubicaciones"].includes(module) && isAdmin()) {
      const td = document.createElement("td"), wrap = document.createElement("div"); wrap.className = "row-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "button secondary small"; setButtonIcon(edit, "edit", "Editar", true);
      edit.addEventListener("click", () => openRecordEdit(row.id)); wrap.append(edit);
      const del = document.createElement("button"); del.type = "button"; del.className = "button danger small"; setButtonIcon(del, module === "mantenimientos" ? "x" : "trash", module === "mantenimientos" ? "Anular mantenimiento" : "Eliminar", true);
      del.addEventListener("click", () => deleteRecord(row.id)); wrap.append(del);
      td.append(wrap); tr.append(td);
    }
    if (module === "usuarios" && isAdmin()) {
      const td = document.createElement("td"), wrap = document.createElement("div"); wrap.className = "row-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "button secondary small"; setButtonIcon(edit, "edit", "Editar", true);
      edit.addEventListener("click", () => openUserEdit(row.id)); wrap.append(edit);
      const del = document.createElement("button"); del.type = "button"; del.className = "button danger small"; setButtonIcon(del, "trash", "Eliminar", true);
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
  const sequence = ++loadSequence;
  $("notice").textContent = "Cargando datos…";
  $("add-equipment").hidden = active !== "equipos" || !isAdmin();
  $("add-user").hidden = active !== "usuarios" || !isAdmin();
  $("add-record").hidden = !["mantenimientos","insumos","repuestos","ubicaciones"].includes(active) || !isAdmin();
  $("metrics").hidden = active !== "dashboard";
  $("enable-notifications").hidden = active !== "mantenimientos";
  $("export-report").hidden = active !== "reportes";
  try {
    if (active === "usuarios") {
      usersCache = await request("/api/usuarios");
      if (sequence !== loadSequence) return;
      renderRows(usersCache, columns.usuarios, "usuarios");
    } else {
      const d = await request("/api/dashboard");
      if (sequence !== loadSequence) return;
      $("m-equipos").textContent = d.equipos; $("m-mantenimientos").textContent = d.mantenimientos;
      $("m-insumos").textContent = d.insumos; $("m-alertas").textContent = d.alertas;
      if (active === "dashboard") {
        const alerts = await request("/api/mantenimientos/alertas").catch(() => []);
        if (sequence !== loadSequence) return;
        const overdue = alerts.filter(item => item.estadoCiclo === "Vencido").length;
        const upcoming = alerts.filter(item => item.estadoCiclo === "Próximo").length;
        const noHistory = alerts.filter(item => item.estadoCiclo === "Sin historial").length;
        renderRows([
          { modulo: "Equipos", registros: d.equipos, estado: "Inventario registrado" },
          { modulo: "Mantenimientos", registros: d.mantenimientos, estado: overdue + " vencidos · " + upcoming + " próximos · " + noHistory + " sin historial" },
          { modulo: "Insumos", registros: d.insumos, estado: "Revisión de stock: " + d.alertas + " entre insumos y repuestos" },
          { modulo: "Repuestos", registros: d.repuestos, estado: "Piezas registradas" },
          { modulo: "Ubicaciones", registros: d.ubicaciones, estado: "Ubicaciones registradas" }
        ], columns.dashboard);
      } else if (active === "reportes") {
        const report = await request("/api/reportes");
        if (sequence !== loadSequence) return;
        const rows = [...report.resumen, ...report.ciclo.map(item => ({
          indicador: "Ciclo · " + (item.codigo ? item.codigo + " · " : "") + item.equipo,
          valor: item.proximoMantenimiento ? "Último: " + (item.ultimoMantenimiento || "sin dato") + " · Próximo: " + item.proximoMantenimiento : "Sin mantenimiento completado registrado"
        }))];
        reportRowsCache = rows;
        renderRows(rows, columns.reportes);
      } else {
        const result = await request("/api/" + active);
        if (sequence !== loadSequence) return;
        if (active === "equipos") equipmentCache = result;
        renderRows(result, columns[active], active);
      }
    }
    $("notice").textContent = "Información cargada correctamente.";
  } catch (error) {
    if (sequence !== loadSequence) return;
    $("notice").textContent = error.message;
    renderRows([], columns[active] || columns.dashboard, active);
  }
}
async function startSession() {
  try { const result = await request("/api/auth/me"); csrfToken = result.csrfToken; showApp(result.user); await load(); }
  catch { showLogin(); }
}
function hideEquipmentForm() { $("equipment-form").reset(); updateEquipmentFields(); $("equipment-form").hidden = true; $("equipment-error").textContent = ""; editingEquipmentId = null; $("equipment-form-title").textContent = "Registrar equipo"; }
async function openEquipmentEdit(id) {
  const row = equipmentCache.find(item => Number(item.id) === Number(id));
  if (!row) return;
  editingEquipmentId = Number(id);
  const form = $("equipment-form");
  form.elements.codigo.value = row.codigo || ""; form.elements.nombre.value = row.nombre || "";
  form.elements.tipo.value = row.tipo || ""; form.elements.marca.value = row.marca || "";
  form.elements.modelo.value = row.modelo || ""; form.elements.procesador.value = row.procesador || ""; form.elements.ram.value = row.ram || "";
  form.elements.almacenamiento.value = row.almacenamiento || ""; form.elements.sistemaOperativo.value = row.sistemaOperativo || "";
  form.elements.tecnologia.value = row.tecnologia || ""; form.elements.conexion.value = row.conexion || ""; form.elements.resolucion.value = row.resolucion || "";
  form.elements.color.value = row.color === null || row.color === undefined ? "" : String(Number(row.color)); form.elements.capacidad.value = row.capacidad || "";
  form.elements.direccionIP.value = row.direccionIP || ""; form.elements.observaciones.value = row.observaciones || "";
  form.elements.estado.value = row.estado || "Activo"; form.elements.fechaCompra.value = row.fechaCompra ? String(row.fechaCompra).slice(0,10) : "";
  try { await loadLocations(); form.elements.ubicacionId.value = row.ubicacionId ? String(row.ubicacionId) : ""; }
  catch (error) { $("equipment-error").textContent = error.message; }
  $("equipment-form-title").textContent = "Editar equipo #" + id; $("equipment-error").textContent = "";
  form.hidden = false; updateEquipmentFields(); form.elements.nombre.focus(); form.scrollIntoView({ behavior: "smooth", block: "start" });
}
async function deleteEquipment(id) {
  if (!confirm("¿Retirar el equipo #" + id + "? Se conservará el historial de mantenimiento.")) return;
  try { await request("/api/equipos/" + id, { method: "DELETE" }); $("notice").textContent = "Equipo retirado. Se conserva su historial."; await load(); }
  catch (error) { $("notice").textContent = error.message; }
}

const recordConfigs = {
  mantenimientos: { title:"Mantenimiento", fields:[
    {name:"equipo",label:"Equipo *",type:"select",required:true},{name:"tipo",label:"Tipo *",type:"select",required:true,options:["Preventivo","Correctivo","Predictivo","Instalación","Inspección"]},
    {name:"fecha",label:"Fecha *",type:"date",required:true},{name:"estado",label:"Estado *",type:"select",required:true,options:["Pendiente","En proceso","Completado","Cancelado"]},
    {name:"tecnico",label:"Técnico responsable",type:"text"},{name:"descripcion",label:"Descripción / trabajo realizado",type:"textarea"}
  ]},
  insumos: { title:"Insumo", fields:[{name:"nombre",label:"Nombre *",type:"text",required:true},{name:"unidad",label:"Unidad",type:"text",placeholder:"unidad, litro, caja..."},{name:"existencia",label:"Existencia *",type:"number",min:"0",step:"0.01",required:true},{name:"minimo",label:"Stock mínimo *",type:"number",min:"0",step:"0.01",required:true}]},
  repuestos: { title:"Repuesto", fields:[{name:"codigo",label:"Código",type:"text"},{name:"nombre",label:"Nombre *",type:"text",required:true},{name:"existencia",label:"Existencia buena *",type:"number",min:"0",step:"1",required:true},{name:"danados",label:"Existencia dañada *",type:"number",min:"0",step:"1",required:true},{name:"minimo",label:"Stock mínimo *",type:"number",min:"0",step:"1",required:true}]},
  ubicaciones: { title:"Ubicación", fields:[{name:"nombre",label:"Nombre *",type:"text",required:true},{name:"descripcion",label:"Descripción",type:"textarea"}]}
};
let editingRecordId = null;
function updateEquipmentFields() {
  const type = String($("equipment-type")?.value || "").toLowerCase();
  const groups = [
    {selector:".pc-field", show:["pc","laptop","computadora"].some(v => type.includes(v))},
    {selector:".printer-field", show:["impresora","escaner","escáner"].some(v => type.includes(v))},
    {selector:".other-field", show:!["pc","laptop","computadora","impresora","escaner","escáner"].some(v => type.includes(v))}
  ];
  groups.forEach(({selector,show}) => document.querySelectorAll(selector).forEach(el => {
    el.hidden = !show;
    if (!show) el.querySelectorAll("input,select,textarea").forEach(input => { input.value = ""; });
  }));
}
$("equipment-type").addEventListener("change", updateEquipmentFields);
function hideRecordForm() { $("record-form").reset(); $("record-form").hidden = true; $("record-error").textContent = ""; editingRecordId = null; }
async function openRecordCreate() {
  hideRecordForm(); $("equipment-form").hidden = true; $("user-form").hidden = true;
  const config = recordConfigs[active]; if (!config) return;
  $("record-form-title").textContent = "Registrar " + config.title.toLowerCase();
  await buildRecordFields(config, {});
  $("record-form").hidden = false; $("record-form").scrollIntoView({behavior:"smooth",block:"start"});
}
async function openRecordEdit(id) {
  const rows = await request("/api/" + active);
  const row = rows.find(item => Number(item.id) === Number(id)); if (!row) return;
  editingRecordId = Number(id); $("equipment-form").hidden = true; $("user-form").hidden = true;
  const config = recordConfigs[active]; $("record-form-title").textContent = "Editar " + config.title.toLowerCase() + " #" + id;
  await buildRecordFields(config, row);
  $("record-form").hidden = false; $("record-form").scrollIntoView({behavior:"smooth",block:"start"});
}
async function buildRecordFields(config, row) {
  const holder = $("record-fields"); holder.replaceChildren();
  const equipmentOptions = active === "mantenimientos" ? await request("/api/equipos") : [];
  for (const field of config.fields) {
    const label = document.createElement("label"); label.textContent = field.label;
    let input;
    if (field.type === "select") {
      input = document.createElement("select");
      const opts = field.name === "equipo" ? equipmentOptions.map(e => ({value:e.id,label:(e.codigo ? e.codigo + " · " : "") + e.nombre})) : field.options.map(v => ({value:v,label:v}));
      if (!field.required) opts.unshift({value:"",label:"Seleccionar"});
      for (const data of opts) { const option=document.createElement("option"); option.value=String(data.value); option.textContent=data.label; input.append(option); }
    } else if (field.type === "textarea") { input=document.createElement("textarea"); input.rows=3; input.maxLength=5000; }
    else { input=document.createElement("input"); input.type=field.type; if(field.min!==undefined)input.min=field.min;if(field.step!==undefined)input.step=field.step; }
    input.name=field.name; if(field.required)input.required=true; if(field.placeholder)input.placeholder=field.placeholder;
    const value=row[field.name] ?? (field.name==="estado" ? "Pendiente" : "");
    input.value=value===null?"":(field.type==="date"?String(value).slice(0,10):String(value));
    label.append(input); holder.append(label);
  }
}
async function deleteRecord(id) {
  const config=recordConfigs[active]; if(!confirm(active === "mantenimientos" ? "¿Anular el mantenimiento #" + id + "? Se conservará en el historial con estado Cancelado." : "¿Eliminar este registro de " + config.title.toLowerCase() + " #" + id + "? Esta acción no se puede deshacer."))return;
  try { await request("/api/"+active+"/"+id,{method:"DELETE"}); $("notice").textContent="Registro eliminado."; await load(); }
  catch(error){$("notice").textContent=error.message;}
}
async function sendMaintenanceNotifications(manual = true) {
  if (active !== "mantenimientos") { if(manual)$("notice").textContent = "Las notificaciones están disponibles únicamente en Mantenimientos."; return; }
  if (!("Notification" in window)) { if(manual)$("notice").textContent = "Este navegador no admite notificaciones del sistema."; return; }
  if (Notification.permission === "default" && manual) {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { $("notice").textContent = "No se concedió permiso para notificaciones."; return; }
  }
  if (Notification.permission !== "granted") { if(manual)$("notice").textContent = "Pulsa Activar notificaciones y permite las notificaciones del sitio."; return; }
  try {
    const alerts = await request("/api/mantenimientos/alertas");
    if (!alerts.length) { if(manual)$("notice").textContent = "No hay mantenimientos vencidos ni próximos en los siguientes 30 días."; return; }
    const day = managuaDate();
    if (!manual && localStorage.getItem("manteniMax-notified-day") === day) return;
    const overdue = alerts.filter(a => a.estadoCiclo === "Vencido").length;
    const missing = alerts.filter(a => a.estadoCiclo === "Sin historial").length;
    const upcoming = alerts.filter(a => a.estadoCiclo === "Próximo").length;
    new Notification("ManteniMax · Mantenimiento preventivo", {body: overdue + " vencidos · " + upcoming + " próximos · " + missing + " sin historial. Abre Mantenimientos para revisar los equipos."});
    localStorage.setItem("manteniMax-notified-day", day);
    if(manual)$("notice").textContent = "Notificación de mantenimiento enviada: " + alerts.length + " equipos requieren atención."
  } catch(error) { if(manual)$("notice").textContent = error.message; }
}
$("enable-notifications").addEventListener("click", () => sendMaintenanceNotifications(true));
function exportReportCsv() {
  if (!reportRowsCache.length) { $("notice").textContent = "No hay datos para exportar. Actualiza el reporte primero."; return; }
  const escapeCell = value => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const csv = ["Indicador,Valor", ...reportRowsCache.map(row => [row.indicador,row.valor].map(escapeCell).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], {type:"text/csv;charset=utf-8;"}));
  const link = document.createElement("a"); link.href = url; link.download = "reporte-mantenimax-" + new Date().toISOString().slice(0,10) + ".csv";
  document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  $("notice").textContent = "Reporte CSV descargado.";
}
$("export-report").addEventListener("click", exportReportCsv);

$("add-record").addEventListener("click",openRecordCreate);
$("cancel-record").addEventListener("click",hideRecordForm);
$("record-form").addEventListener("submit",async event=>{
  event.preventDefault();$("record-error").textContent="";
  const data=Object.fromEntries(new FormData(event.currentTarget).entries());
  for(const key of ["nombre","unidad","codigo","tecnico","descripcion","tipo","estado"]) if(typeof data[key]==="string")data[key]=data[key].trim();
  if(data.equipo)data.equipo=Number(data.equipo);
  for(const key of ["existencia","danados","minimo"])if(data[key]!==undefined)data[key]=Number(data[key]);
  try{const id=editingRecordId;await request(id?"/api/"+active+"/"+id:"/api/"+active,{method:id?"PUT":"POST",body:JSON.stringify(data)});hideRecordForm();$("notice").textContent="Registro guardado correctamente.";await load();}
  catch(error){$("record-error").textContent=error.message;}
});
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

$("toggle-login-password").addEventListener("click", () => {
  const input = $("login-password");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  const button = $("toggle-login-password");
  button.setAttribute("aria-pressed", String(show));
  button.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
  button.title = show ? "Ocultar contraseña" : "Mostrar contraseña";
  button.innerHTML = show
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.2 4.1"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
});
$("login-form").addEventListener("submit", async event => {
  event.preventDefault(); $("login-error").textContent = "";
  const email = $("login-email").value.trim(), password = $("login-password").value;
  try {
    const result = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    csrfToken = result.csrfToken; showApp(result.user); $("login-form").reset(); active = "dashboard"; $("metrics").hidden = false;
    document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === active));
    $("page-title").textContent = titles[active]; $("table-title").textContent = "Actividad del sistema"; await load();
  } catch (error) { $("login-error").textContent = error.message; }
});
$("logout").addEventListener("click", async () => {
  try { await request("/api/auth/logout", { method: "POST" }); } catch { /* Se limpia la vista local aunque la sesión ya haya expirado. */ }
  showLogin("Has cerrado la sesión.");
});
document.querySelectorAll(".nav").forEach(btn => btn.addEventListener("click", async () => {
  const menuToggle = $("mobile-menu-toggle");
  const sidebar = document.querySelector(".sidebar");
  sidebar.classList.remove("menu-open");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Abrir menú");
  active = btn.dataset.view;
  $("metrics").hidden = active !== "dashboard";
  if (active === "usuarios" && !isAdmin()) { active = "dashboard"; $("notice").textContent = "No tienes permiso para gestionar usuarios."; }
  document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === active));
  $("page-title").textContent = titles[active]; $("table-title").textContent = active === "dashboard" ? "Actividad del sistema" : titles[active];
  $("equipment-form").hidden = true; $("user-form").hidden = true; $("record-form").hidden = true;
  if (active === "equipos") { try { await loadLocations(); } catch (error) { $("notice").textContent = error.message; } }
  await load();
  if (active === "mantenimientos" && "Notification" in window && Notification.permission === "granted") await sendMaintenanceNotifications(false);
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
  for (const key of ["codigo","nombre","tipo","marca","modelo","procesador","ram","almacenamiento","sistemaOperativo","tecnologia","conexion","resolucion","capacidad","direccionIP","observaciones","estado"]) data[key] = String(data[key] || "").trim();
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
      if (!isAdmin({rol:data.rol})) { active = "dashboard"; $("page-title").textContent = titles[active]; }
    }
    await load();
  } catch (error) { $("user-error").textContent = error.message; }
});

const mobileMenuToggle = $("mobile-menu-toggle");
const mobileSidebar = document.querySelector(".sidebar");
mobileMenuToggle.addEventListener("click", () => {
  const open = mobileSidebar.classList.toggle("menu-open");
  mobileMenuToggle.setAttribute("aria-expanded", String(open));
  mobileMenuToggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && mobileSidebar.classList.contains("menu-open")) {
    mobileSidebar.classList.remove("menu-open");
    mobileMenuToggle.setAttribute("aria-expanded", "false");
    mobileMenuToggle.setAttribute("aria-label", "Abrir menú");
    mobileMenuToggle.focus();
  }
});
window.addEventListener("resize", () => {
  if (window.innerWidth > 700) {
    mobileSidebar.classList.remove("menu-open");
    mobileMenuToggle.setAttribute("aria-expanded", "false");
    mobileMenuToggle.setAttribute("aria-label", "Abrir menú");
  }
});

applyInterfaceIcons();
startSession();
