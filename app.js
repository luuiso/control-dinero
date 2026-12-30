"use strict";
// Todo se guarda cifrado en el propio dispositivo. La app no envía datos a ningún sitio.
const CLAVE = "dinero.caja", META = "dinero.meta", VUELTAS = 600000;
const app = document.getElementById("app");
let llave = null, sal = null, datos = null, mes = hoy().slice(0, 7), salida = 0;

const nuevosDatos = () => ({
  movs: [],
  cats: {
    g: ["Casa", "Compra", "Comer fuera", "Transporte", "Deporte", "Mi gente", "Salud", "Suscripciones", "Ropa", "Viajes", "Otros"],
    i: ["Nómina", "Otros trabajos", "Extra", "Otros"]
  }
});

function hoy() {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";");
const eur = c => (c / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const meta = () => JSON.parse(localStorage.getItem(META) || "{}");
const ponMeta = m => localStorage.setItem(META, JSON.stringify({ ...meta(), ...m }));

function aBase64(buf) {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}
const deBase64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derivar(clave, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(clave), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: VUELTAS, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function guardar() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, llave, new TextEncoder().encode(JSON.stringify(datos)));
  localStorage.setItem(CLAVE, JSON.stringify({ v: 1, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(cifrado) }));
}

// Lanza un error si la contraseña no es la buena o el texto no es una copia.
async function abrir(texto, clave) {
  const c = JSON.parse(texto);
  const salt = deBase64(c.sal);
  const k = await derivar(clave, salt);
  const plano = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deBase64(c.iv) }, k, deBase64(c.datos));
  return { k, salt, d: JSON.parse(new TextDecoder().decode(plano)) };
}

function pintar(html) {
  app.innerHTML = html;
  scrollTo(0, 0);
}
const fallo = t => { $("error").textContent = t; };
const ERROR = '<div class="error" id="error" role="alert"></div>';

function bloquear() {
  llave = sal = datos = null;
  localStorage.getItem(CLAVE) ? entrar() : bienvenida();
}

function bienvenida() {
  pintar(`<h1>Mi dinero</h1><p class="nota">En este móvil todavía no hay datos.</p>
    <button class="principal ancho" id="crear">Empezar de cero</button>
    <button class="ancho" id="recuperar">Recuperar copia</button>`);
  $("crear").onclick = crear;
  $("recuperar").onclick = () => recuperar(bienvenida);
}

function crear() {
  pintar(`<h1>Crea tu contraseña</h1>
    <p class="nota">Mínimo 12 caracteres. Una frase de cuatro o cinco palabras va muy bien.
    <b>Si la olvidas, nadie puede recuperar tus datos.</b></p>
    <form id="f"><input type="password" id="c1" placeholder="Contraseña" autocomplete="new-password">
    <input type="password" id="c2" placeholder="Repítela" autocomplete="new-password">${ERROR}
    <button class="principal ancho">Crear</button></form>
    <button class="ancho" id="volver">Volver</button>`);
  $("volver").onclick = bienvenida;
  $("f").onsubmit = async e => {
    e.preventDefault();
    const c = $("c1").value;
    if (c.length < 12) return fallo("Necesita al menos 12 caracteres.");
    if (c !== $("c2").value) return fallo("Las dos contraseñas no coinciden.");
    sal = crypto.getRandomValues(new Uint8Array(16));
    llave = await derivar(c, sal);
    datos = nuevosDatos();
    await guardar();
    localStorage.removeItem(META);
    navigator.storage?.persist?.();
    inicio();
  };
}

function entrar() {
  pintar(`<h1>Hola, Luiso</h1><p class="nota">Pon tu contraseña para entrar.</p>
    <form id="f"><input type="password" id="c" placeholder="Contraseña" autocomplete="current-password">${ERROR}
    <button class="principal ancho">Entrar</button></form>`);
  $("f").onsubmit = async e => {
    e.preventDefault();
    fallo("");
    try {
      const r = await abrir(localStorage.getItem(CLAVE), $("c").value);
      llave = r.k; sal = r.salt; datos = r.d;
      inicio();
    } catch { fallo("Contraseña incorrecta."); }
  };
}

function inicio() {
  const delMes = datos.movs.filter(m => m.fecha.startsWith(mes))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
  const suma = t => delMes.filter(m => m.tipo === t).reduce((s, m) => s + m.centimos, 0);
  const entra = suma("i"), sale = suma("g");
  const porCat = {};
  delMes.filter(m => m.tipo === "g").forEach(m => { porCat[m.cat] = (porCat[m.cat] || 0) + m.centimos; });
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const nombre = new Date(mes + "-15").toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const m = meta();
  const avisar = m.pendiente && (!m.copia || Date.now() - m.copia > 86400000);

  pintar(`<div class="fila"><button class="fijo" id="antes" aria-label="Mes anterior">‹</button>
    <div class="centro">${esc(nombre)}</div>
    <button class="fijo" id="despues" aria-label="Mes siguiente">›</button></div>
    <p class="nota pegado">Te queda este mes</p><div class="grande">${eur(entra - sale)}</div>
    <div class="fila"><div class="caja entra">Ingresado<strong>${eur(entra)}</strong></div>
    <div class="caja sale">Gastado<strong>${eur(sale)}</strong></div></div>
    <button class="principal ancho" id="apuntar">+ Apuntar</button>
    ${avisar ? '<div class="aviso">Tienes apuntes sin copiar. Haz una copia.</div>' : ""}
    ${cats.length ? "<h2>En qué se va</h2>" + cats.map(([c, v]) =>
      `<div class="fila"><span>${esc(c)}</span><span class="fijo">${eur(v)}</span></div><progress max="${sale}" value="${v}"></progress>`).join("") : ""}
    <h2>Apuntes</h2>
    ${delMes.length ? delMes.map(x => `<button class="mov" data-id="${x.id}">
      <span>${esc(x.cat)}${x.nota ? " · " + esc(x.nota) : ""}<br><small class="nota">${x.fecha.split("-").reverse().join("/")}</small></span>
      <span class="${x.tipo === "i" ? "positivo" : ""}">${x.tipo === "i" ? "+" : "−"}${eur(x.centimos)}</span></button>`).join("")
      : '<p class="nota">Nada apuntado este mes.</p>'}
    <h2>Copia de seguridad</h2>
    <p class="nota">${m.copia ? "Última copia: " + new Date(m.copia).toLocaleString("es-ES") : "Todavía no has hecho ninguna."}</p>
    ${ERROR}<button class="ancho" id="copia">Hacer copia</button>
    <button class="ancho" id="recuperar">Recuperar copia</button>
    <button class="ancho" id="salir">Bloquear</button>`);

  const mover = n => {
    const d = new Date(mes + "-15T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    mes = d.toISOString().slice(0, 7);
    inicio();
  };
  $("antes").onclick = () => mover(-1);
  $("despues").onclick = () => mover(1);
  $("apuntar").onclick = () => formulario();
  $("copia").onclick = hacerCopia;
  $("recuperar").onclick = () => recuperar(inicio);
  $("salir").onclick = bloquear;
  app.querySelectorAll(".mov").forEach(b => {
    b.onclick = () => formulario(datos.movs.find(x => x.id === Number(b.dataset.id)));
  });
}

function formulario(original) {
  const f = original ? { ...original, importe: (original.centimos / 100).toFixed(2).replace(".", ",") }
    : { tipo: "g", cat: datos.cats.g[0], fecha: hoy(), nota: "", importe: "" };
  const dibujar = () => {
    if (!datos.cats[f.tipo].includes(f.cat)) f.cat = datos.cats[f.tipo][0];
    pintar(`<div class="fila"><button class="fijo" id="volver" aria-label="Volver">‹</button>
      <button id="g" class="${f.tipo === "g" ? "principal" : ""}">Gasto</button>
      <button id="i" class="${f.tipo === "i" ? "principal" : ""}">Ingreso</button></div>
      <input class="importe" id="importe" inputmode="decimal" placeholder="0,00 €" aria-label="Importe" value="${esc(f.importe)}">${ERROR}
      <div class="rejilla">${datos.cats[f.tipo].map((c, n) =>
        `<button data-n="${n}" class="${c === f.cat ? "principal" : ""}">${esc(c)}</button>`).join("")}</div>
      <div class="fila"><input id="nueva" placeholder="Nueva categoría" maxlength="20"><button class="fijo" id="crear">Crear</button></div>
      <input type="date" id="fecha" aria-label="Fecha" value="${esc(f.fecha)}">
      <input id="nota" placeholder="Nota (opcional)" maxlength="60" value="${esc(f.nota)}">
      <button class="principal ancho" id="ok">Guardar</button>
      ${original ? '<button class="ancho sale" id="borrar">Borrar apunte</button>' : ""}`);
    ["importe", "fecha", "nota"].forEach(k => { $(k).oninput = e => { f[k] = e.target.value; fallo(""); }; });
    $("volver").onclick = inicio;
    $("g").onclick = () => { f.tipo = "g"; dibujar(); };
    $("i").onclick = () => { f.tipo = "i"; dibujar(); };
    app.querySelectorAll("[data-n]").forEach(b => { b.onclick = () => { f.cat = datos.cats[f.tipo][b.dataset.n]; dibujar(); }; });
    $("crear").onclick = async () => {
      const n = $("nueva").value.trim();
      if (!n) return fallo("Escribe el nombre de la categoría.");
      if (!datos.cats[f.tipo].includes(n)) { datos.cats[f.tipo].push(n); await cambiar(); }
      f.cat = n;
      dibujar();
    };
    $("ok").onclick = async () => {
      const t = f.importe.trim().replace(",", ".");
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(t) || !(Number(t) > 0)) return fallo("Escribe un importe válido, por ejemplo 12,50.");
      if (!f.fecha) return fallo("Elige una fecha.");
      $("ok").disabled = true;
      const mov = { id: original ? original.id : Date.now(), tipo: f.tipo, cat: f.cat, fecha: f.fecha, nota: f.nota.trim(), centimos: Math.round(Number(t) * 100) };
      datos.movs = datos.movs.filter(x => x.id !== mov.id).concat(mov);
      await cambiar();
      mes = mov.fecha.slice(0, 7);
      inicio();
    };
    if (original) $("borrar").onclick = async () => {
      if (!confirm("¿Borrar este apunte?")) return;
      datos.movs = datos.movs.filter(x => x.id !== original.id);
      await cambiar();
      inicio();
    };
  };
  dibujar();
}

async function cambiar() {
  await guardar();
  ponMeta({ pendiente: true });
}

// La copia es la misma caja cifrada que hay en el móvil.
async function hacerCopia() {
  const nombre = `copia-gastos-${hoy()}.txt`;
  const archivo = new File([localStorage.getItem(CLAVE)], nombre, { type: "text/plain" });
  try {
    if (navigator.canShare?.({ files: [archivo] })) {
      await navigator.share({ files: [archivo] });
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(archivo);
      a.download = nombre;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    ponMeta({ copia: Date.now(), pendiente: false });
    if (datos) inicio();
  } catch (e) {
    if (e.name !== "AbortError") fallo("No se ha podido hacer la copia.");
  }
}

function recuperar(volver) {
  pintar(`<h1>Recuperar copia</h1>
    <p class="nota">Elige el archivo «copia-gastos» y pon la contraseña que tenías al hacerlo.</p>
    <label class="boton ancho" for="archivo" id="etiqueta">Elegir archivo</label>
    <input type="file" id="archivo">
    <form id="f"><input type="password" id="c" placeholder="Contraseña de la copia" autocomplete="current-password">${ERROR}
    <button class="principal ancho">Recuperar</button></form>
    <button class="ancho" id="volver">Volver</button>`);
  $("volver").onclick = volver;
  $("archivo").onchange = () => { $("etiqueta").textContent = $("archivo").files[0]?.name || "Elegir archivo"; fallo(""); };
  $("f").onsubmit = async e => {
    e.preventDefault();
    const a = $("archivo").files[0];
    if (!a) return fallo("Primero elige el archivo.");
    if (a.size > 5e6) return fallo("Ese archivo no parece una copia.");
    let texto, r;
    try {
      texto = await a.text();
      r = await abrir(texto, $("c").value);
      if (!Array.isArray(r.d.movs) || !r.d.cats) throw new Error();
    } catch { return fallo("No se puede abrir: contraseña incorrecta o archivo equivocado."); }
    if (localStorage.getItem(CLAVE) && !confirm("Se sustituirán los datos de este móvil por los de la copia. ¿Seguir?")) return;
    localStorage.setItem(CLAVE, texto);
    ponMeta({ copia: a.lastModified, pendiente: false });
    llave = r.k; sal = r.salt; datos = r.d;
    navigator.storage?.persist?.();
    inicio();
  };
}

// Se bloquea sola si la app lleva más de dos minutos en segundo plano.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) salida = Date.now();
  else if (llave && Date.now() - salida > 120000) bloquear();
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
bloquear();
