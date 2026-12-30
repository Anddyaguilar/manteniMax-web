#!/usr/bin/env node
"use strict";

// Pruebas de humo no destructivas para controles visibles desde fuera.
// Las peticiones de escritura se hacen sin sesión y no modifican datos.
const assert = require("node:assert/strict");
const baseUrl = (process.env.BASE_URL || "https://mantenimax-web.onrender.com").replace(/\/+$/, "");

async function check(name, run) {
  try { await run(); console.log("PASS  " + name); return true; }
  catch (error) { console.error("FAIL  " + name + ": " + error.message); return false; }
}
async function request(path, options = {}) {
  return fetch(baseUrl + path, {
    redirect: "manual",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
}
async function main() {
  console.log("Pruebas de seguridad ManteniMax: " + baseUrl);
  let passed = 0, failed = 0;
  const run = async (name, test) => { if (await check(name, test)) passed++; else failed++; };

  await run("HTTPS en el destino", async () => {
    assert.equal(new URL(baseUrl).protocol, "https:", "BASE_URL debe usar HTTPS");
  });
  await run("Cabeceras de seguridad HTTP", async () => {
    const response = await request("/");
    assert.ok(response.ok, "La página principal debe responder correctamente");
    assert.ok(response.headers.get("content-security-policy"), "Falta Content-Security-Policy");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.ok(response.headers.get("x-frame-options") || /frame-ancestors/i.test(response.headers.get("content-security-policy") || ""));
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.ok(response.headers.get("strict-transport-security"), "Falta HSTS");
  });
  await run("Endpoint de salud sin detalles internos", async () => {
    const response = await request("/api/health");
    assert.equal(response.status, 200, "Aplicación/base de datos no saludable (HTTP " + response.status + ")");
    const body = await response.json();
    assert.equal(body.status, "ok");
    assert.equal(Object.hasOwn(body, "database"), false, "No debe exponer estado interno de conexión");
  });
  await run("Alertas protegidas contra acceso anónimo", async () => {
    const response = await request("/api/mantenimientos/alertas");
    assert.equal(response.status, 401, "La ruta debe rechazar usuarios no autenticados");
  });
  await run("Escritura protegida contra acceso anónimo", async () => {
    const response = await request("/api/equipos", { method: "POST", headers: { Origin: baseUrl }, body: JSON.stringify({ nombre: "SECURITY-TEST-NO-GUARDAR" }) });
    assert.equal(response.status, 401, "La ruta debe rechazar usuarios no autenticados");
  });
  await run("Rechazo de solicitudes de escritura sin Origin", async () => {
    const response = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "test@example.com", password: "not-a-real-password" }) });
    assert.equal(response.status, 403, "Debe rechazar escrituras sin Origin");
  });
  await run("Intento básico de SQL injection en login", async () => {
    const response = await request("/api/auth/login", {
      method: "POST",
      headers: { Origin: baseUrl },
      body: JSON.stringify({ email: "' OR '1'='1' --", password: "not-a-real-password" })
    });
    assert.ok([400, 401].includes(response.status), "Respuesta inesperada al payload SQLi: HTTP " + response.status);
    const body = await response.json().catch(() => ({}));
    assert.equal(body.user === undefined, true, "El payload no debe iniciar sesión");
  });
  await run("Administración de usuarios protegida", async () => {
    const response = await request("/api/usuarios");
    assert.equal(response.status, 401, "La lista de usuarios no debe ser pública");
  });

  console.log("\nResultado: " + passed + " correctas; " + failed + " fallidas.");
  if (failed) process.exitCode = 1;
}
main().catch(error => { console.error("No se pudieron completar las pruebas: " + error.message); process.exitCode = 1; });
