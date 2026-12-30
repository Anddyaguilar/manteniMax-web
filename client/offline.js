(() => {
  "use strict";
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/service-worker.js").catch(() => {}));
  }
  const overlayId = "mantenimax-offline-screen";
  function showOffline() {
    if (document.getElementById(overlayId)) return;
    const screen = document.createElement("section");
    screen.id = overlayId;
    screen.className = "offline-screen";
    screen.setAttribute("role", "alert");
    screen.setAttribute("aria-live", "assertive");
    screen.innerHTML = `
      <div class="offline-card">
        <div class="offline-brand"><span class="offline-brand-icon">M</span> ManteniMax</div>
        <div class="offline-art" role="img" aria-label="Ilustración animada de una conexión de red interrumpida">
          <div class="offline-cloud"><i></i><i></i><i></i></div>
          <div class="offline-signal"><span></span><span></span><span></span><b>×</b></div>
          <div class="offline-ground"></div>
          <div class="offline-person"><div class="offline-hat"></div><div class="offline-head"><i></i><i></i></div><div class="offline-shirt"></div><div class="offline-arm"></div><div class="offline-leg left"></div><div class="offline-leg right"></div></div>
          <div class="offline-router"><span></span><i></i><i></i><i></i></div>
          <span class="offline-spark spark-a">✦</span><span class="offline-spark spark-b">·</span>
        </div>
        <p class="offline-kicker">CONEXIÓN INTERRUMPIDA</p>
        <h1>¡Ups! Te has quedado sin conexión</h1>
        <p class="offline-description">Parece que Internet se ha desconectado. ManteniMax está esperando a que vuelva la señal.</p>
        <div class="offline-status"><span class="offline-status-dot"></span><span id="offline-status-text">Sin conexión a Internet</span></div>
        <button class="offline-retry" type="button" id="offline-retry">Comprobar conexión <span aria-hidden="true">↻</span></button>
        <p class="offline-note">No cierres esta pestaña. La pantalla se cerrará automáticamente al recuperar la conexión.</p>
      </div>`;
    document.body.appendChild(screen);
    screen.querySelector("#offline-retry").addEventListener("click", () => {
      const status = screen.querySelector("#offline-status-text");
      status.textContent = navigator.onLine ? "Conexión detectada; comprobando…" : "Todavía no hay conexión";
      if (navigator.onLine) window.location.reload();
    });
  }
  function hideOffline() {
    const screen = document.getElementById(overlayId);
    if (!screen) return;
    screen.classList.add("offline-screen-leaving");
    window.setTimeout(() => screen.remove(), 220);
  }
  window.addEventListener("offline", showOffline);
  window.addEventListener("online", () => {
    const status = document.querySelector("#offline-status-text");
    if (status) status.textContent = "Conexión recuperada";
    hideOffline();
  });
  if (!navigator.onLine) showOffline();
})();