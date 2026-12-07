// Editor de la carta: cambia menu.json desde el navegador, sin bloc de notas.
// En la notebook (acceso "Editar carta") guarda en la carpeta y "Publicar" la sube a GitHub.
// Desde internet (el iPhone) guarda directo en GitHub con una llave guardada en ese celular: ver nube.js.
"use strict";

const ETIQUETAS = ["Nuevo", "Promo", "Más pedido", "Liviano", "Vegano"]; // Sin TACC tiene su propio botón
const ETIQUETAS_OFERTAS = ["Combo", "2x1", "3x2", "Promo", "Happy hour", "Solo hoy"];
const EMOJIS = ["☕", "🥐", "🥤", "🧃", "🍰", "🧁", "🍪", "🍫", "🍦", "🥪", "🍕", "🍔", "🌭", "🥗", "🍝", "🥟", "🌮", "🍳", "🍺", "🍷", "🛒", "🍽️"];
const DIAS = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
const SEMANA = [["lun", "Lun"], ["mar", "Mar"], ["mie", "Mié"], ["jue", "Jue"], ["vie", "Vie"], ["sab", "Sáb"], ["dom", "Dom"]];

const $ = (selector) => document.querySelector(selector);

// Abierto desde internet (el celular): se guarda directo en GitHub, sin la notebook.
const EN_INTERNET = typeof Nube !== "undefined" && Nube.activo;

// Dirección de una foto de la carta ("fotos/x.webp") vista desde el editor.
function urlFoto(src) {
  return EN_INTERNET ? Nube.urlFoto(src) : "/" + src;
}

let datos = null;
let sinGuardar = false;
let guardando = false;
let negocioAbierto = false;
let porEnfocar = null; // producto u oferta recién agregado: se pone el cursor en su nombre
const abiertos = new Set(); // productos y ofertas con todos los datos desplegados

// ---------- Utilidades ----------

// el("div", { class: "x", onclick: fn }, hijo1, hijo2…)
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [clave, valor] of Object.entries(props)) {
    if (valor == null || valor === false) continue;
    if (clave.startsWith("on")) e.addEventListener(clave.slice(2), valor);
    else if (clave === "class") e.className = valor;
    else if (clave in e && clave !== "list") e[clave] = valor;
    else e.setAttribute(clave, valor === true ? "" : valor);
  }
  for (const h of hijos.flat()) if (h != null && h !== false) e.append(h);
  return e;
}

// 5200 -> "5.200"
function pesos(n) {
  return n == null || n === "" ? "" : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

// "$ 5.200" -> 5200 ; "" -> null
function leerPrecio(texto) {
  const digitos = String(texto).replace(/\D/g, "");
  return digitos ? Number(digitos) : null;
}

// WhatsApp necesita el número internacional: "261 264-1587" -> "5492612641587" (igual que en la carta).
function numeroWhatsApp(texto) {
  const d = String(texto || "").replace(/\D/g, "").replace(/^00/, "").replace(/^0/, "");
  if (d.length === 10) return "549" + d;
  if (d.length === 12 && d.startsWith("54") && d[2] !== "9") return "549" + d.slice(2);
  return d;
}

function ayudaWhatsApp(texto) {
  const n = numeroWhatsApp(texto);
  if (!n) return "Vacío = no aparece el botón de WhatsApp.";
  if (n.length < 12) return "⚠ Parece incompleto. Poné el código de área y el número, ej.: 261 264-1587.";
  return `✓ Los clientes te van a escribir al +${n.slice(0, 2)} ${n.slice(2, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}

// ---------- Ofertas: cuándo se ven (misma cuenta que hace la carta) ----------

function minutos(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function hora(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  return m ? Number(m[1]) + (m[2] === "00" ? "" : ":" + m[2]) + " h" : "";
}

function fechaCorta(iso) {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${Number(m[2])}/${Number(m[1])}` : "";
}

function hoyISO(t) {
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

// Devuelve [texto, color] para mostrar al lado de cada oferta.
function estadoOferta(o, t = new Date()) {
  if (o.activa === false) return ["Pausada: no se ve en la carta", "gris"];
  const hoy = hoyISO(t);
  if (o.fin && hoy > o.fin) return [`Terminó el ${fechaCorta(o.fin)}: ya no se ve`, "gris"];
  if (o.inicio && hoy < o.inicio) return [`Empieza el ${fechaCorta(o.inicio)}`, "naranja"];
  const m = t.getHours() * 60 + t.getMinutes();
  const desde = minutos(o.desde);
  const hasta = minutos(o.hasta);
  const nocturna = desde != null && hasta != null && hasta <= desde;
  let dia = DIAS[t.getDay()];
  if (nocturna && m < hasta) dia = DIAS[(t.getDay() + 6) % 7];
  if (o.dias && o.dias.length && !o.dias.includes(dia)) return ["Hoy no se ve (no es uno de sus días)", "gris"];
  if (nocturna) {
    return m >= desde || m < hasta ? ["Se ve ahora en la carta", "verde"] : [`Hoy se ve desde las ${hora(o.desde)}`, "naranja"];
  }
  if (desde != null && m < desde) return [`Hoy se ve desde las ${hora(o.desde)}`, "naranja"];
  if (hasta != null && m >= hasta) return [`Hoy ya terminó (era hasta las ${hora(o.hasta)})`, "gris"];
  return ["Se ve ahora en la carta", "verde"];
}

function descuento(precio, antes) {
  return precio != null && antes != null && antes > precio ? Math.round((1 - precio / antes) * 100) : 0;
}

async function pedir(url, opciones = {}) {
  let r;
  try {
    r = await fetch(url, { ...opciones, cache: "no-store", headers: { "X-Editor-Carta": "1", ...(opciones.headers || {}) } });
  } catch {
    throw new Error("No me puedo comunicar con la notebook. ¿Cerraste la ventana negra de la carta? Volvé a abrir “Editar carta”.");
  }
  let cuerpo = null;
  try { cuerpo = await r.json(); } catch { /* respuesta sin datos */ }
  if (!r.ok) throw new Error((cuerpo && cuerpo.error) || "Algo salió mal. Probá de nuevo.");
  return cuerpo;
}

let temporizadorAviso = null;
function avisar(texto, tipo = "") {
  const aviso = $("#aviso");
  aviso.textContent = texto;
  aviso.className = "aviso visible " + tipo;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { aviso.className = "aviso " + tipo; }, tipo === "error" ? 7000 : 3500);
}

function mostrarDialogo(titulo, ...contenido) {
  $("#dialogo-titulo").textContent = titulo;
  $("#dialogo-cuerpo").replaceChildren(...contenido);
  const d = $("#dialogo");
  if (!d.open) d.showModal();
}

// ---------- Estado de guardado ----------

function marcar() {
  sinGuardar = true;
  actualizarEstado();
}

// null = no se sabe (carpeta sin GitHub o sin respuesta); true = hay cambios guardados que los clientes todavía no ven.
let sinPublicar = null;

async function consultarPublicacion() {
  if (EN_INTERNET) {
    // Desde el celular, guardar ya es publicar.
    sinPublicar = false;
    actualizarEstado();
    return;
  }
  try {
    sinPublicar = (await pedir("/api/estado")).sinPublicar;
  } catch {
    sinPublicar = null;
  }
  actualizarEstado();
}

function actualizarEstado() {
  const estado = $("#estado");
  if (guardando) {
    estado.textContent = EN_INTERNET ? "Publicando…" : "Guardando…";
    estado.className = "estado";
  } else if (sinGuardar) {
    estado.textContent = "● Tenés cambios sin guardar";
    estado.className = "estado pendiente";
  } else if (sinPublicar) {
    estado.textContent = "● Guardado. Falta publicar para que lo vean los clientes";
    estado.className = "estado publicar";
  } else if (sinPublicar === false) {
    estado.textContent = "✓ Todo guardado y publicado";
    estado.className = "estado listo";
  } else {
    estado.textContent = "✓ Todo guardado";
    estado.className = "estado listo";
  }
  $("#guardar").disabled = !sinGuardar || guardando;
  $("#guardar").classList.toggle("atencion", sinGuardar && !guardando);
  $("#publicar").classList.toggle("atencion", !sinGuardar && !!sinPublicar);
}

// ---------- Campos ----------

function campoTexto(etiqueta, obj, clave, opciones = {}) {
  const props = {
    value: obj[clave] ?? "",
    placeholder: opciones.placeholder || "",
    class: opciones.enfocar ? "enfocar" : null,
    oninput: (e) => {
      const v = e.target.value;
      if (v.trim() || opciones.guardarVacio) obj[clave] = v;
      else delete obj[clave];
      marcar();
      if (opciones.alCambiar) opciones.alCambiar(v);
    },
  };
  const control = opciones.largo
    ? el("textarea", { ...props, rows: 2 })
    : el("input", { type: "text", ...props, list: opciones.lista });
  return el("label", { class: "campo" },
    el("span", {}, etiqueta),
    control,
    opciones.ayuda ? el("small", {}, opciones.ayuda) : null);
}

function campoPrecio(etiqueta, obj, clave, opciones = {}) {
  const input = el("input", {
    type: "text",
    inputmode: "numeric",
    value: pesos(obj[clave]),
    placeholder: opciones.placeholder || "Precio",
    "aria-label": etiqueta || opciones.placeholder || "Precio",
    oninput: (e) => {
      const n = leerPrecio(e.target.value);
      if (n == null) delete obj[clave];
      else obj[clave] = n;
      marcar();
      if (opciones.alCambiar) opciones.alCambiar();
    },
    onblur: (e) => { e.target.value = pesos(obj[clave]); },
  });
  return el("label", { class: "campo precio" },
    etiqueta ? el("span", {}, etiqueta) : null,
    el("div", { class: "con-signo" }, el("b", {}, "$"), input));
}

function campoHorario(etiqueta, obj, clave, tipo, alCambiar) {
  return el("label", { class: "campo" },
    el("span", {}, etiqueta),
    el("input", {
      type: tipo, // "time" (hora) o "date" (fecha)
      value: obj[clave] || "",
      oninput: (e) => {
        if (e.target.value) obj[clave] = e.target.value;
        else delete obj[clave];
        marcar();
        alCambiar();
      },
    }));
}

function interruptor(encendido, texto, alCambiar, titulo) {
  return el("label", { class: "interruptor", title: titulo },
    el("input", { type: "checkbox", checked: encendido, onchange: (e) => alCambiar(e.target.checked) }),
    el("span", { class: "pista" }),
    el("span", { class: "texto" }, texto));
}

function botonesMover(lista, i) {
  const mover = (destino) => {
    const [item] = lista.splice(i, 1);
    lista.splice(destino, 0, item);
    marcar();
    dibujar();
  };
  return el("span", { class: "mover" },
    el("button", { type: "button", class: "btn secundario chico", title: "Mover un lugar más arriba", disabled: i === 0, onclick: () => mover(i - 1) }, "↑ Subir"),
    el("button", { type: "button", class: "btn secundario chico", title: "Mover un lugar más abajo", disabled: i === lista.length - 1, onclick: () => mover(i + 1) }, "↓ Bajar"));
}

// Botón para abrir o cerrar todos los datos de un producto, oferta o agregado.
function botonEditar(abierto, alternar) {
  return el("button", { type: "button", class: "btn secundario editar" + (abierto ? " cerrar" : ""), onclick: alternar },
    abierto ? "▴ Cerrar" : "✏️ Editar");
}

// ---------- Acomodar fotos (zoom y posición) ----------
// No se toca el archivo: en menu.json queda, al lado de la foto, cómo acomodarla
// (ej.: "foto_ajuste": { "zoom": 1.3, "x": 40, "y": 55, "proporcion": 1.5 }).
// zoom 1 = la foto llena justo el recuadro; x / y = posición de 0 a 100 (50 = centrada);
// proporcion = ancho / alto de la foto. La carta hace la misma cuenta (estilos.css, .encuadre).

const ZOOM_MAXIMO = 4;

// Dónde se ve cada foto en la carta. La primera forma es la principal (la del recuadro grande).
const FORMAS = {
  producto: (p) => [
    p.destacado ? { nombre: "En la carta (recomendado)", proporcion: 16 / 9 } : { nombre: "En la carta", proporcion: 1 },
    { nombre: "Al tocarlo", proporcion: 4 / 3 },
    p.precio_anterior != null ? { nombre: "En ofertas", proporcion: 16 / 10 } : null,
  ].filter(Boolean),
  oferta: () => [{ nombre: "En la carta", proporcion: 16 / 10 }, { nombre: "Al tocarla", proporcion: 4 / 3 }],
  sugerencia: () => [{ nombre: "En el pedido", proporcion: 1 }, { nombre: "Al tocarla", proporcion: 4 / 3 }],
  portada: () => [{ nombre: "En el celular", proporcion: 390 / 230 }, { nombre: "En la computadora", proporcion: 1280 / 230 }],
  logo: () => [{ nombre: "Logo", proporcion: 1, redondo: true }],
};

const claveAjuste = (clave) => clave + "_ajuste";

function ajusteValido(a) {
  return a && typeof a === "object" && Number(a.proporcion) > 0 ? a : null;
}

// Pone (o actualiza) en un "span.encuadre" los números que usa el CSS.
function aplicarAjuste(caja, a) {
  caja.style.setProperty("--r", a.proporcion);
  caja.style.setProperty("--z", a.zoom);
  caja.style.setProperty("--x", a.x / 100);
  caja.style.setProperty("--y", a.y / 100);
  caja.classList.toggle("achicada", a.zoom < 1);
}

// La foto como se va a ver en la carta (con su zoom y posición, si tiene).
function imagenEncuadrada(src, ajuste) {
  const a = ajusteValido(ajuste);
  if (!a) return el("img", { src: urlFoto(src), alt: "" });
  const caja = el("span", { class: "encuadre" },
    el("img", { class: "relleno", src: urlFoto(src), alt: "" }),
    el("img", { src: urlFoto(src), alt: "" }));
  aplicarAjuste(caja, a);
  return caja;
}

// Zoom con el que la foto entra entera en un recuadro de esa proporción.
function zoomFotoEntera(proporcionFoto, proporcionMarco) {
  return Math.min(proporcionMarco / proporcionFoto, proporcionFoto / proporcionMarco);
}

function abrirEncuadre(obj, clave, formas) {
  const src = obj[clave];
  if (!src) return;
  const lista = formas();
  const principal = lista[0];
  const anterior = ajusteValido(obj[claveAjuste(clave)]);
  const a = anterior ? { ...anterior } : { zoom: 1, x: 50, y: 50, proporcion: 1 };
  let cargada = false;

  const cajas = [];
  const marco = (forma, grande) => {
    const caja = el("span", { class: "encuadre" },
      el("img", { class: "relleno", src: urlFoto(src), alt: "" }),
      el("img", { src: urlFoto(src), alt: "" }));
    cajas.push(caja);
    return el("div", {
      class: "marco" + (grande ? " marco-principal" : "") + (forma.redondo ? " redondo" : ""),
      style: `aspect-ratio: ${forma.proporcion}`,
    }, caja);
  };
  // El ancho va en el recuadro de afuera: así no depende de la foto.
  const figura = (forma, recuadro, grande) => el("figure", {
    class: "forma",
    style: `width: min(100%, ${Math.round((grande ? 340 : 84) * forma.proporcion)}px)`,
  }, recuadro, el("figcaption", {}, forma.nombre));

  const principalMarco = marco(principal, true);
  principalMarco.tabIndex = 0;
  principalMarco.title = "Arrastrá para mover · ruedita para acercar o alejar";

  const zoomMinimo = () => Math.min(0.5, zoomFotoEntera(a.proporcion, principal.proporcion) * 0.8);
  const barra = el("input", { type: "range", class: "zoom-barra", min: 0.5, max: ZOOM_MAXIMO, step: 0.01, value: a.zoom, "aria-label": "Zoom" });
  const listo = el("button", { type: "button", class: "btn principal", disabled: true }, "Listo");

  const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
  function refrescar() {
    a.zoom = limitar(a.zoom, zoomMinimo(), ZOOM_MAXIMO);
    a.x = limitar(a.x, 0, 100);
    a.y = limitar(a.y, 0, 100);
    for (const c of cajas) aplicarAjuste(c, a);
    barra.min = zoomMinimo();
    barra.value = a.zoom;
  }

  // Mueve la foto "dx, dy" píxeles en el recuadro grande (como si la arrastraras).
  function mover(dx, dy, desde = a) {
    const { width: cw, height: ch } = principalMarco.getBoundingClientRect();
    const ancho = Math.max(cw, ch * a.proporcion) * a.zoom;
    const alto = ancho / a.proporcion;
    // La foto queda en: izquierda = (ancho del marco − ancho de la foto) × x. Se despeja x.
    if (Math.abs(cw - ancho) > 0.5) a.x = desde.x + (100 * dx) / (cw - ancho);
    if (Math.abs(ch - alto) > 0.5) a.y = desde.y + (100 * dy) / (ch - alto);
    refrescar();
  }

  function zoom(nuevo) {
    a.zoom = nuevo;
    refrescar();
  }

  let arrastre = null;
  principalMarco.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    principalMarco.setPointerCapture(e.pointerId);
    arrastre = { px: e.clientX, py: e.clientY, x: a.x, y: a.y };
    principalMarco.classList.add("arrastrando");
  });
  principalMarco.addEventListener("pointermove", (e) => {
    if (arrastre) mover(e.clientX - arrastre.px, e.clientY - arrastre.py, arrastre);
  });
  const soltar = () => { arrastre = null; principalMarco.classList.remove("arrastrando"); };
  principalMarco.addEventListener("pointerup", soltar);
  principalMarco.addEventListener("pointercancel", soltar);
  principalMarco.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom(a.zoom * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  principalMarco.addEventListener("keydown", (e) => {
    const paso = e.shiftKey ? 30 : 8;
    const teclas = {
      ArrowLeft: () => mover(-paso, 0), ArrowRight: () => mover(paso, 0),
      ArrowUp: () => mover(0, -paso), ArrowDown: () => mover(0, paso),
      "+": () => zoom(a.zoom * 1.1), "-": () => zoom(a.zoom / 1.1),
    };
    if (teclas[e.key]) { e.preventDefault(); teclas[e.key](); }
  });
  barra.addEventListener("input", () => zoom(Number(barra.value)));

  // La proporción real de la foto se sabe recién cuando termina de cargar.
  const imgPrincipal = principalMarco.querySelector("img:not(.relleno)");
  const alCargar = () => {
    if (!imgPrincipal.naturalWidth) return;
    a.proporcion = Math.round((imgPrincipal.naturalWidth / imgPrincipal.naturalHeight) * 10000) / 10000;
    cargada = true;
    listo.disabled = false;
    refrescar();
  };
  if (imgPrincipal.complete) alCargar();
  else imgPrincipal.addEventListener("load", alCargar);
  imgPrincipal.addEventListener("error", () => avisar("No pude abrir la foto para acomodarla.", "error"));

  const otras = lista.slice(1);
  const dialogo = el("dialog", { class: "dialogo dialogo-encuadre" },
    el("h2", {}, "Acomodar foto"),
    el("p", { class: "ayuda" }, "Arrastrá la foto (con el dedo o el mouse) para moverla. Con la barra o los botones − y + la acercás o alejás. Si la alejás de más, el borde se rellena con la misma foto borrosa."),
    figura(principal, principalMarco, true),
    el("div", { class: "zoom" },
      el("button", { type: "button", class: "icono", title: "Alejar", onclick: () => zoom(a.zoom / 1.15) }, "−"),
      barra,
      el("button", { type: "button", class: "icono", title: "Acercar", onclick: () => zoom(a.zoom * 1.15) }, "+")),
    el("div", { class: "zoom-atajos" },
      el("button", { type: "button", class: "btn secundario chico", onclick: () => { a.zoom = zoomFotoEntera(a.proporcion, principal.proporcion); a.x = 50; a.y = 50; refrescar(); } }, "Ver la foto entera"),
      el("button", { type: "button", class: "btn secundario chico", onclick: () => { a.zoom = 1; a.x = 50; a.y = 50; refrescar(); } }, "Centrar y llenar")),
    otras.length
      ? el("div", { class: "otras-formas" },
          el("span", { class: "rotulo" }, "Así se ve en otros lugares de la carta:"),
          el("div", { class: "otras-fila" }, otras.map((f) => figura(f, marco(f, false), false))))
      : null,
    el("div", { class: "acciones-dialogo" },
      el("button", { type: "button", class: "btn secundario", onclick: () => dialogo.close() }, "Cancelar"),
      listo));

  listo.addEventListener("click", () => {
    if (!cargada) return;
    const k = claveAjuste(clave);
    const redondo = (v, d) => Math.round(v * d) / d;
    const nuevo = { zoom: redondo(a.zoom, 1000), x: redondo(a.x, 10), y: redondo(a.y, 10), proporcion: a.proporcion };
    if (Math.abs(nuevo.zoom - 1) < 0.005 && Math.abs(nuevo.x - 50) < 0.5 && Math.abs(nuevo.y - 50) < 0.5) delete obj[k];
    else obj[k] = nuevo;
    if (JSON.stringify(obj[k] || null) !== JSON.stringify(anterior || null)) {
      marcar();
      dibujar();
      avisar("Foto acomodada. Acordate de guardar.");
    }
    dialogo.close();
  });
  dialogo.addEventListener("close", () => dialogo.remove());

  document.body.append(dialogo);
  dialogo.showModal();
  refrescar();
  principalMarco.focus();
}

// Foto de un producto o logo del local: se achica sola (en la notebook o en el celular) y queda en la carpeta fotos.
// "formas": dónde se ve en la carta (ver FORMAS), para poder acomodarla con zoom y posición.
function bloqueFoto(obj, clave, nombreSugerido, alternativa, rotulo, formas) {
  const estado = el("small", { class: "estado-foto" }, obj[clave] ? "" : "Sin foto: se muestra el emoji.");
  const acomodar = () => abrirEncuadre(obj, clave, formas);

  async function subir(archivo) {
    if (!archivo) return;
    if (!archivo.type.startsWith("image/") && !/\.(heic|heif)$/i.test(archivo.name)) {
      estado.textContent = "Eso no es una foto.";
      return;
    }
    estado.textContent = "Achicando y guardando la foto…";
    try {
      const nombre = nombreSugerido() || archivo.name.replace(/\.[^.]+$/, "");
      const r = EN_INTERNET
        ? await Nube.prepararFoto(archivo, nombre)
        : await pedir("/api/foto?nombre=" + encodeURIComponent(nombre), { method: "POST", body: archivo });
      obj[clave] = r.foto;
      delete obj[claveAjuste(clave)]; // foto nueva: arranca centrada
      marcar();
      dibujar();
      avisar(`Foto lista (${r.kb} KB). Acomodala y acordate de guardar.`);
      acomodar();
    } catch (e) {
      estado.textContent = e.message;
    }
  }

  const forma = obj[clave] ? formas()[0] : null;
  const archivo = el("input", { type: "file", accept: "image/*", hidden: true, onchange: (e) => subir(e.target.files[0]) });
  const vista = el("div", {
    class: "foto-vista" + (forma ? " con-foto" : "") + (forma && forma.redondo ? " redondo" : ""),
    style: forma ? `aspect-ratio: ${forma.proporcion}` : null,
    title: obj[clave] ? "Tocá para acomodar la foto (zoom y posición). También podés arrastrar otra foto acá." : "Podés arrastrar una foto acá",
    ondragover: (e) => { e.preventDefault(); vista.classList.add("arrastrando"); },
    ondragleave: () => vista.classList.remove("arrastrando"),
    ondrop: (e) => { e.preventDefault(); vista.classList.remove("arrastrando"); subir(e.dataTransfer.files[0]); },
    onclick: () => (obj[clave] ? acomodar() : archivo.click()),
  }, obj[clave] ? imagenEncuadrada(obj[clave], obj[claveAjuste(clave)]) : el("span", {}, alternativa));

  return el("div", { class: "foto" },
    el("span", { class: "rotulo" }, rotulo),
    vista,
    el("div", { class: "botones-foto" },
      obj[clave] ? el("button", { type: "button", class: "btn secundario chico", onclick: acomodar }, "↔ Acomodar") : null,
      el("button", { type: "button", class: "btn secundario chico", onclick: () => archivo.click() }, obj[clave] ? "Cambiar foto" : "Subir foto"),
      obj[clave] ? el("button", { type: "button", class: "link peligro", onclick: () => { delete obj[clave]; delete obj[claveAjuste(clave)]; marcar(); dibujar(); } }, "Quitar") : null),
    estado,
    archivo);
}

// ---------- Letra de la carta ----------
// Misma lista que carta.js (TIPOGRAFIAS): si se agrega una, sumarla en los dos lados.
const TIPOGRAFIAS = [
  { clave: "fredoka", nombre: "Fredoka", nota: "La de siempre: redonda y simpática", familia: '"Fredoka", sans-serif', google: "Fredoka:wght@500;600;700" },
  { clave: "baloo", nombre: "Baloo 2", nota: "Parecida a la de siempre, más gordita", familia: '"Baloo 2", sans-serif', google: "Baloo+2:wght@500;600;700;800" },
  { clave: "fraunces", nombre: "Fraunces", nota: "Clásica de panadería, más elegante", familia: '"Fraunces", serif', google: "Fraunces:wght@900", unaSola: true },
  { clave: "caprasimo", nombre: "Caprasimo", nota: "Retro, años 70", familia: '"Caprasimo", serif', google: "Caprasimo", unaSola: true },
  { clave: "shrikhand", nombre: "Shrikhand", nota: "Inclinada, muy golosa", familia: '"Shrikhand", serif', google: "Shrikhand", unaSola: true },
  { clave: "bricolage", nombre: "Bricolage", nota: "Moderna y prolija", familia: '"Bricolage Grotesque", sans-serif', google: "Bricolage+Grotesque:wght@600;700;800" },
  { clave: "bebas", nombre: "Bebas Neue", nota: "Alta y finita, todo en mayúsculas", familia: '"Bebas Neue", sans-serif', google: "Bebas+Neue", unaSola: true },
];
let letrasPedidas = false;

function bloqueTipografia(n) {
  // Para que cada muestra se vea con su letra, el editor baja las 7 (solo acá, no en la carta).
  if (!letrasPedidas) {
    letrasPedidas = true;
    document.head.append(el("link", {
      rel: "stylesheet",
      href: "https://fonts.googleapis.com/css2?" + ["Nunito:wght@600;800", ...TIPOGRAFIAS.map((t) => t.google)].map((f) => "family=" + f).join("&") + "&display=swap",
    }));
  }
  const elegida = TIPOGRAFIAS.some((t) => t.clave === n.tipografia) ? n.tipografia : "fredoka";
  // Muestra con un producto real de la carta (el primero con precio).
  const ejemplo = (datos.categorias || []).flatMap((c) => c.productos || []).find((p) => p.nombre && p.precio != null)
    || { nombre: "Medialunas x3", precio: 2400 };
  const elegir = (clave) => {
    if (clave === "fredoka") delete n.tipografia;
    else n.tipografia = clave;
    marcar();
    dibujar();
  };
  return el("div", { class: "tipografia-config" },
    el("strong", {}, "Letra de la carta"),
    el("p", { class: "ayuda" }, "Cambia la letra del nombre del local, los títulos y los precios. El texto chico (descripciones) queda igual para que se lea bien."),
    el("div", { class: "letras", role: "radiogroup", "aria-label": "Letra de la carta" },
      TIPOGRAFIAS.map((t) => el("button", {
        type: "button",
        class: "letra" + (t.clave === elegida ? " elegida" : ""),
        role: "radio",
        "aria-checked": t.clave === elegida ? "true" : "false",
        onclick: () => elegir(t.clave),
      },
        el("span", { class: "letra-rotulo" }, (t.clave === elegida ? "✓ " : "") + t.nombre),
        el("span", { class: "letra-local", style: `font-family: ${t.familia}${t.unaSola ? "; font-synthesis: none" : ""}` }, n.nombre || "Mi local"),
        el("span", { class: "letra-producto" }, ejemplo.nombre),
        el("span", { class: "letra-precio", style: `font-family: ${t.familia}${t.unaSola ? "; font-synthesis: none" : ""}` }, el("small", {}, "$"), pesos(ejemplo.precio)),
        el("span", { class: "letra-nota" }, t.nota)))));
}

// ---------- Horario del local: Abierto / Cerrado (misma cuenta que hace la carta) ----------

const DIAS_NOMBRE = { lun: "lunes", mar: "martes", mie: "miércoles", jue: "jueves", vie: "viernes", sab: "sábado", dom: "domingo" };

// Hora argentina (UTC-3), como la carta.
function ahoraArgentina() {
  const t = new Date();
  return new Date(t.getTime() + (t.getTimezoneOffset() - 180) * 60000);
}

function turnosValidos(n) {
  return (n.horarios || []).filter((h) => minutos(h.desde) != null && minutos(h.hasta) != null && minutos(h.desde) !== minutos(h.hasta));
}

function aLas(hhmm, esCierre) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!m) return "";
  const h = Number(m[1]);
  if (esCierre && h === 0 && m[2] === "00") return "a la medianoche";
  const texto = h + (m[2] === "00" ? "" : ":" + m[2]);
  return (h === 1 ? "a la " : "a las ") + texto + " h";
}

// [texto, color] de lo que la carta dice ahora.
function estadoLocal(n, t = ahoraArgentina()) {
  const lista = turnosValidos(n);
  if (!lista.length) return null;
  const diasDe = (h) => (h.dias && h.dias.length ? h.dias : SEMANA.map(([d]) => d));
  const m = t.getHours() * 60 + t.getMinutes();
  const hoy = DIAS[t.getDay()];
  const ayer = DIAS[(t.getDay() + 6) % 7];
  for (const h of lista) {
    const desde = minutos(h.desde);
    const hasta = minutos(h.hasta);
    const nocturno = hasta < desde || hasta === 0;
    const deHoy = diasDe(h).includes(hoy) && m >= desde && (nocturno || m < hasta);
    const deAnoche = nocturno && hasta > 0 && m < hasta && diasDe(h).includes(ayer);
    if (deHoy || deAnoche) return [`Abierto · cierra ${aLas(h.hasta, true)}`, "verde"];
  }
  for (let d = 0; d <= 7; d++) {
    const dia = DIAS[(t.getDay() + d) % 7];
    const desdes = lista.filter((h) => diasDe(h).includes(dia) && !(d === 0 && minutos(h.desde) <= m)).map((h) => h.desde).sort();
    if (desdes.length) {
      const cuando = d === 0 ? "hoy" : d === 1 ? "mañana" : `el ${DIAS_NOMBRE[dia]}`;
      return [`Cerrado · abre ${cuando} ${aLas(desdes[0])}`, "naranja"];
    }
  }
  return ["Cerrado", "naranja"];
}

function bloqueHorario(n) {
  const lista = Array.isArray(n.horarios) ? n.horarios : [];
  const estado = el("small", { class: "estado-oferta" });
  const refrescar = () => {
    const e = estadoLocal(n);
    estado.textContent = e ? `Ahora la carta dice: ${e[0]}` : "";
    estado.className = "estado-oferta " + (e ? e[1] : "");
  };
  refrescar();

  if (!lista.length) {
    return el("div", { class: "horario-config" },
      campoTexto("Horario", n, "horario", { guardarVacio: true, placeholder: "Ej.: Lunes a sábado de 8 a 21 h" }),
      el("button", {
        type: "button", class: "btn chico",
        onclick: () => {
          n.horarios = [{ dias: ["lun", "mar", "mie", "jue", "vie", "sab"], desde: "08:00", hasta: "21:00" }];
          marcar();
          dibujar();
        },
      }, "🕒 Cargar días y horas"),
      el("small", { class: "ayuda" }, "Con días y horas, la carta muestra “Abierto” o “Cerrado” y no deja mandar pedidos por WhatsApp cuando está cerrado."));
  }

  const incompleto = lista.some((h) => minutos(h.desde) == null || minutos(h.hasta) == null);
  return el("div", { class: "horario-config" },
    el("strong", {}, "Horario de atención"),
    el("p", { class: "ayuda" }, "La carta muestra “Abierto” o “Cerrado” y, cerrado, no deja mandar pedidos por WhatsApp. Si cortás al mediodía, agregá otro horario para la tarde. Si cerrás después de las 12 de la noche, poné la hora igual (ej.: de 20:00 a 02:00)."),
    lista.map((h, i) => el("div", { class: "turno" },
      bloqueDias(h, refrescar),
      el("div", { class: "dos" },
        campoHorario("Abre a las", h, "desde", "time", refrescar),
        campoHorario("Cierra a las", h, "hasta", "time", refrescar)),
      el("button", {
        type: "button", class: "link",
        onclick: () => {
          lista.splice(i, 1);
          if (!lista.length) delete n.horarios;
          marcar();
          dibujar();
        },
      }, lista.length > 1 ? "✕ Quitar este horario" : "✕ Quitar días y horas (volver al horario escrito)"))),
    el("button", {
      type: "button", class: "link",
      onclick: () => { lista.push({ dias: ["lun", "mar", "mie", "jue", "vie", "sab"], desde: "17:00", hasta: "21:00" }); marcar(); dibujar(); },
    }, "+ Agregar otro horario (ej.: a la tarde)"),
    incompleto ? el("p", { class: "ayuda alerta" }, "⚠ Completá la hora de abrir y de cerrar.") : null,
    estado);
}

// ---------- Bloques ----------

function bloqueNegocio() {
  const n = datos.negocio;
  let ayudaWa = null;
  const campoWa = campoTexto("WhatsApp", n, "whatsapp", {
    guardarVacio: true,
    placeholder: "Ej.: 261 264-1587",
    ayuda: ayudaWhatsApp(n.whatsapp),
    alCambiar: (v) => { ayudaWa.textContent = ayudaWhatsApp(v); },
  });
  ayudaWa = campoWa.querySelector("small");

  const tieneWa = numeroWhatsApp(n.whatsapp).length >= 12;
  const pedidos = el("div", { class: "pedidos-config" },
    el("strong", {}, "Pedidos"),
    el("p", { class: "ayuda" }, "Los clientes siempre pueden armar su pedido en la carta y mostrárselo al mozo. Si activás WhatsApp, además les aparece el botón “Pedir por WhatsApp” y el pedido te llega escrito, con el total y si es para comer en el local o para retirar (el cliente tiene que elegirlo)."),
    interruptor(!!n.pedidos_whatsapp, "Recibir pedidos por WhatsApp", (on) => {
      if (on) n.pedidos_whatsapp = true;
      else delete n.pedidos_whatsapp;
      marcar();
      dibujar();
    }),
    !tieneWa && n.pedidos_whatsapp ? el("p", { class: "ayuda alerta" }, "⚠ Para que funcione, completá el número de WhatsApp de arriba.") : null,
    n.pedidos_whatsapp
      ? interruptor(!!n.envio, "Hacemos envíos a domicilio (suma la opción “Envío” y pide la dirección)", (on) => {
          if (on) n.envio = true;
          else delete n.envio;
          marcar();
        })
      : null);

  return el("details", { id: "sec-negocio", class: "bloque negocio", open: negocioAbierto, ontoggle: (e) => { negocioAbierto = e.target.open; } },
    el("summary", {}, el("strong", {}, "Datos del local"), el("span", {}, " · nombre, horario, WhatsApp, pedidos, portada, logo y letra")),
    el("div", { class: "columnas" },
      el("div", {},
        el("div", { class: "grilla" },
          campoTexto("Nombre del local", n, "nombre", { guardarVacio: true }),
          campoTexto("Debajo del nombre", n, "subtitulo", { guardarVacio: true, placeholder: "Ej.: Cafetería · Minimarket" }),
          campoTexto("Dirección", n, "direccion", { guardarVacio: true, ayuda: "Toca y abre Google Maps. Poné calle, número y ciudad." }),
          campoWa,
          campoTexto("Instagram", n, "instagram", { guardarVacio: true, placeholder: "Ej.: tucafe", ayuda: "Solo el usuario, sin @. Vacío = no aparece." }),
          campoTexto("Medios de pago", n, "pagos", { placeholder: "Ej.: Efectivo · Débito · Mercado Pago", ayuda: "Opcional. Aparece arriba y al pie de la carta." })),
        bloqueHorario(n),
        pedidos),
      el("div", { class: "fotos-local" },
        bloqueFoto(n, "portada", () => "portada", "Sin portada", "Foto de portada (arriba de todo)", FORMAS.portada),
        bloqueFoto(n, "logo", () => "logo", "Sin logo", "Logo (opcional)", FORMAS.logo))),
    bloqueTipografia(n));
}

// ---------- Ofertas ----------

function bloqueDias(o, alCambiar) {
  const elegidos = () => (o.dias && o.dias.length ? o.dias : SEMANA.map(([d]) => d));
  const fijar = (lista) => {
    const ordenados = SEMANA.map(([d]) => d).filter((d) => lista.includes(d));
    if (ordenados.length === 7) delete o.dias;
    else o.dias = ordenados;
    marcar();
    alCambiar();
    dibujar();
  };
  return el("div", { class: "campo" },
    el("span", {}, "Qué días"),
    el("div", { class: "dias" },
      SEMANA.map(([d, corto]) => el("button", {
        type: "button",
        class: "dia",
        "aria-pressed": String(elegidos().includes(d)),
        onclick: () => {
          const actual = elegidos();
          if (actual.includes(d)) {
            if (actual.length === 1) return avisar("Tiene que quedar al menos un día.", "error");
            fijar(actual.filter((x) => x !== d));
          } else fijar([...actual, d]);
        },
      }, corto)),
      el("span", { class: "atajos" },
        el("button", { type: "button", class: "link", onclick: () => fijar(SEMANA.map(([d]) => d)) }, "Todos"),
        el("button", { type: "button", class: "link", onclick: () => fijar(["lun", "mar", "mie", "jue", "vie"]) }, "Lun a vie"),
        el("button", { type: "button", class: "link", onclick: () => fijar(["sab", "dom"]) }, "Fin de semana"))));
}

function tarjetaOferta(o, i) {
  const abierto = abiertos.has(o);
  const alternar = () => { abierto ? abiertos.delete(o) : abiertos.add(o); dibujar(); };
  const titulo = el("strong", {}, o.titulo || "Oferta sin nombre");
  const [textoEstado, color] = estadoOferta(o);
  const estado = el("small", { class: "estado-oferta " + color }, textoEstado);
  const refrescarEstado = () => {
    const [t, c] = estadoOferta(o);
    estado.textContent = t;
    estado.className = "estado-oferta " + c;
  };
  const ahorro = el("small", { class: "ahorro" });
  const refrescarAhorro = () => {
    const pct = descuento(o.precio, o.precio_anterior);
    ahorro.textContent = pct > 0
      ? `En la carta sale el sello “-${pct}%” y el precio normal tachado.`
      : "Si ponés el precio normal, la carta muestra cuánto se ahorra (ej.: -20%).";
  };
  refrescarAhorro();

  const fila = el("div", { class: "fila" },
    el("div", { class: "mini", onclick: alternar }, o.foto ? imagenEncuadrada(o.foto, o.foto_ajuste) : el("span", {}, "🔥")),
    el("button", { type: "button", class: "nombre", onclick: alternar }, titulo, estado),
    campoPrecio(null, o, "precio", { alCambiar: refrescarAhorro }),
    interruptor(o.activa !== false, o.activa === false ? "Pausada" : "Activa", (on) => {
      if (on) delete o.activa;
      else o.activa = false;
      marcar();
      dibujar();
    }, "Pausar la oferta sin borrarla"),
    botonEditar(abierto, alternar));

  let detalle = null;
  if (abierto) {
    detalle = el("div", { class: "detalle" },
      el("div", { class: "columnas" },
        el("div", {},
          campoTexto("Nombre de la oferta", o, "titulo", { enfocar: porEnfocar === o, placeholder: "Ej.: Desayuno completo", alCambiar: (v) => { titulo.textContent = v || "Oferta sin nombre"; } }),
          campoTexto("Qué incluye", o, "descripcion", { largo: true, placeholder: "Ej.: Café con leche + 2 medialunas + jugo de naranja" }),
          el("div", { class: "dos" },
            campoPrecio("Precio normal (sale tachado)", o, "precio_anterior", { placeholder: "Opcional", alCambiar: refrescarAhorro }),
            campoTexto("Etiqueta", o, "etiqueta", { lista: "etiquetas-ofertas", placeholder: "Ej.: Combo, 2x1" })),
          ahorro,
          bloqueDias(o, refrescarEstado),
          el("div", { class: "dos" },
            campoHorario("Desde las", o, "desde", "time", refrescarEstado),
            campoHorario("Hasta las", o, "hasta", "time", refrescarEstado)),
          el("small", { class: "ayuda" }, "Horario vacío = todo el día. Fuera de horario la oferta se esconde sola; antes de que empiece, se ve con “Hoy desde las…”."),
          el("div", { class: "dos" },
            campoHorario("Empieza el", o, "inicio", "date", refrescarEstado),
            campoHorario("Termina el", o, "fin", "date", refrescarEstado)),
          el("small", { class: "ayuda" }, "Fechas opcionales, para promos de una semana o un mes. Después de la fecha final deja de verse sola.")),
        bloqueFoto(o, "foto", () => o.titulo, "🔥", "Foto (la más tentadora que tengas)", FORMAS.oferta)),
      el("div", { class: "acciones-producto" },
        botonesMover(datos.ofertas, i),
        el("button", {
          type: "button", class: "btn chico borrar",
          onclick: () => {
            if (!confirm(`¿Borrar la oferta “${o.titulo || "sin nombre"}”?\n\nSi solo querés que no se vea por un tiempo, mejor pausala.`)) return;
            datos.ofertas.splice(i, 1);
            abiertos.delete(o);
            marcar();
            dibujar();
          },
        }, "🗑 Borrar oferta")));
  }
  return el("article", { class: "producto oferta" + (o.activa === false ? " agotado" : "") + (abierto ? " abierto" : "") }, fila, detalle);
}

function bloqueOfertas() {
  const ofertas = datos.ofertas;
  return el("section", { id: "sec-ofertas", class: "bloque categoria ofertas", hidden: $("#buscar").value.trim() !== "" },
    el("div", { class: "cat-cabecera" },
      el("span", { class: "emoji-fijo", "aria-hidden": "true" }, "🔥"),
      el("h2", { class: "titulo-bloque" }, "Ofertas y combos"),
      el("span", { class: "cuenta" }, ofertas.length === 1 ? "1 oferta" : `${ofertas.length} ofertas`)),
    el("p", { class: "ayuda" }, "Aparecen arriba de todo en la carta, en grande y con foto. Podés elegir días y horario: se prenden y apagan solas. Los productos con “precio antes” también aparecen ahí automáticamente."),
    el("div", { class: "productos" }, ofertas.map(tarjetaOferta)),
    el("button", {
      type: "button", class: "agregar",
      onclick: () => {
        const nueva = { titulo: "" };
        ofertas.push(nueva);
        abiertos.add(nueva);
        porEnfocar = nueva;
        marcar();
        dibujar();
      },
    }, "+ Agregar oferta o combo"));
}

// ---------- "¿Le sumás algo?" (lo que se ofrece al ver el pedido) ----------

function tarjetaSugerencia(s, i) {
  const abierto = abiertos.has(s);
  const agotado = s.disponible === false;
  const alternar = () => { abierto ? abiertos.delete(s) : abiertos.add(s); dibujar(); };
  const titulo = el("strong", {}, s.nombre || "Sin nombre");
  const bajada = el("small", {}, agotado ? "Agotado: no se ofrece" : s.descripcion || "");

  const fila = el("div", { class: "fila" },
    el("div", { class: "mini", onclick: alternar }, s.foto ? imagenEncuadrada(s.foto, s.foto_ajuste) : el("span", {}, "➕")),
    el("button", { type: "button", class: "nombre", onclick: alternar }, titulo, bajada),
    campoPrecio(null, s, "precio"),
    interruptor(!agotado, agotado ? "Agotado" : "En venta", (on) => {
      if (on) delete s.disponible;
      else s.disponible = false;
      marcar();
      dibujar();
    }, "Si está agotado no se ofrece, pero no se borra"),
    botonEditar(abierto, alternar));

  let detalle = null;
  if (abierto) {
    detalle = el("div", { class: "detalle" },
      el("div", { class: "columnas" },
        el("div", {},
          campoTexto("Nombre", s, "nombre", { enfocar: porEnfocar === s, placeholder: "Ej.: Porción extra de papas", alCambiar: (v) => { titulo.textContent = v || "Sin nombre"; } }),
          campoTexto("Descripción", s, "descripcion", {
            largo: true,
            placeholder: "Opcional. Ej.: Para compartir.",
            alCambiar: (v) => { if (!agotado) bajada.textContent = v; },
          })),
        bloqueFoto(s, "foto", () => s.nombre, "➕", "Foto", FORMAS.sugerencia)),
      el("div", { class: "acciones-producto" },
        botonesMover(datos.sugerencias, i),
        el("button", {
          type: "button", class: "btn chico borrar",
          onclick: () => {
            if (!confirm(`¿Borrar “${s.nombre || "esto"}” de “¿Le sumás algo?”?\n\nSi solo se terminó, mejor marcalo como Agotado.`)) return;
            datos.sugerencias.splice(i, 1);
            abiertos.delete(s);
            marcar();
            dibujar();
          },
        }, "🗑 Borrar")));
  }
  return el("article", { class: "producto" + (agotado ? " agotado" : "") + (abierto ? " abierto" : "") }, fila, detalle);
}

function bloqueSugerencias() {
  const lista = datos.sugerencias;
  const enVenta = lista.filter((s) => s.disponible !== false).length;
  return el("section", { id: "sec-sumas", class: "bloque categoria sumas", hidden: $("#buscar").value.trim() !== "" },
    el("div", { class: "cat-cabecera" },
      el("span", { class: "emoji-fijo", "aria-hidden": "true" }, "➕"),
      el("h2", { class: "titulo-bloque" }, "“¿Le sumás algo?”"),
      el("span", { class: "cuenta" }, lista.length === 1 ? "1 cosa" : `${lista.length} cosas`)),
    el("p", { class: "ayuda" }, "Es lo que se le ofrece al cliente cuando abre “Mi pedido”, antes de pedir. Lo que cargues acá aparece solo ahí (no en la carta), en este mismo orden. Ideal para agregados: extra queso, porción de papas, salsas, una bebida…"),
    el("p", { class: "ayuda" }, enVenta
      ? "✓ En “¿Le sumás algo?” se muestra solo lo de esta lista."
      : "Lista vacía (o todo agotado): la carta elige sola qué sugerir, entre los productos de la carta."),
    el("div", { class: "productos" }, lista.map(tarjetaSugerencia)),
    el("button", {
      type: "button", class: "agregar",
      onclick: () => {
        const nueva = { nombre: "" };
        lista.push(nueva);
        abiertos.add(nueva);
        porEnfocar = nueva;
        marcar();
        dibujar();
      },
    }, "+ Agregar a “¿Le sumás algo?”"));
}

function coincide(p) {
  const filtro = $("#buscar").value.trim().toLowerCase();
  if (!filtro) return true;
  const quitarTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return quitarTildes(p.nombre + " " + (p.descripcion || "")).includes(quitarTildes(filtro));
}

function bloqueTamanos(p) {
  const con = Array.isArray(p.variantes) && p.variantes.length > 0;
  const caja = el("div", { class: "tamanos-caja" },
    el("label", { class: "check" },
      el("input", {
        type: "checkbox",
        checked: con,
        onchange: (e) => {
          if (e.target.checked) {
            p.variantes = [{ nombre: "", precio: p.precio ?? null }, { nombre: "", precio: null }];
            delete p.precio;
          } else {
            const primero = (p.variantes || []).find((v) => v.precio != null);
            if (primero) p.precio = primero.precio;
            delete p.variantes;
          }
          marcar();
          dibujar();
        },
      }),
      " Tiene tamaños o versiones con distinto precio"));
  if (con) {
    p.variantes.forEach((v, i) => caja.append(el("div", { class: "variante" },
      el("input", { type: "text", value: v.nombre || "", placeholder: "Ej.: Taza grande", "aria-label": "Nombre del tamaño", oninput: (e) => { v.nombre = e.target.value; marcar(); } }),
      campoPrecio(null, v, "precio"),
      el("button", {
        type: "button", class: "icono", title: "Quitar este tamaño",
        onclick: () => { p.variantes.splice(i, 1); if (!p.variantes.length) delete p.variantes; marcar(); dibujar(); },
      }, "✕"))));
    caja.append(el("button", { type: "button", class: "link", onclick: () => { p.variantes.push({ nombre: "", precio: null }); marcar(); dibujar(); } }, "+ Agregar tamaño"));
  }
  return caja;
}

function tarjetaProducto(c, ci, p, pi) {
  const abierto = abiertos.has(p);
  const agotado = p.disponible === false;
  const alternar = () => { abierto ? abiertos.delete(p) : abiertos.add(p); dibujar(); };

  const titulo = el("strong", {}, p.nombre || "Producto sin nombre");
  const bajada = el("small", {}, agotado ? "Agotado: no aparece en la carta" : p.descripcion || "");
  const marcas = el("span", { class: "marcas" },
    p.destacado ? el("span", { class: "marca destacado", title: "Se ve en grande en la carta" }, "⭐ Recomendado") : null,
    p.sin_tacc ? el("span", { class: "marca sin-tacc", title: "Sale con el sello verde “Sin TACC”" }, "Sin TACC") : null,
    descuento(p.precio, p.precio_anterior) > 0 ? el("span", { class: "marca oferta", title: "Aparece también en Ofertas" }, `🔥 -${descuento(p.precio, p.precio_anterior)}%`) : null);
  // Con un solo tamaño se edita el precio ahí mismo; con varios, se abre para verlos todos.
  const variantes = Array.isArray(p.variantes) ? p.variantes : [];
  const preciosTamanos = variantes.map((v) => v.precio).filter((n) => n != null);
  const precio = variantes.length > 1
    ? el("button", { type: "button", class: "tamanos", onclick: alternar, title: "Ver y cambiar los precios de cada tamaño" },
        el("b", {}, `${variantes.length} tamaños`),
        preciosTamanos.length ? el("small", {}, `desde $ ${pesos(Math.min(...preciosTamanos))}`) : null)
    : variantes.length === 1
      ? campoPrecio(null, variantes[0], "precio")
      : campoPrecio(null, p, "precio", { alCambiar: () => dibujarMarcas() });

  const fila = el("div", { class: "fila" },
    el("div", { class: "mini", onclick: alternar }, p.foto ? imagenEncuadrada(p.foto, p.foto_ajuste) : el("span", {}, c.emoji || "🍽️")),
    el("button", { type: "button", class: "nombre", onclick: alternar }, titulo, marcas, bajada),
    precio,
    interruptor(!agotado, agotado ? "Agotado" : "En venta", (on) => {
      if (on) delete p.disponible;
      else p.disponible = false;
      marcar();
      dibujar();
    }, "Si está agotado no aparece en la carta, pero no se borra"),
    botonEditar(abierto, alternar));

  // Actualiza las marcas (⭐ / 🔥) sin redibujar todo, así no se pierde lo que se está escribiendo.
  function dibujarMarcas() {
    const pct = descuento(p.precio, p.precio_anterior);
    marcas.replaceChildren(...[
      p.destacado ? el("span", { class: "marca destacado" }, "⭐ Recomendado") : null,
      p.sin_tacc ? el("span", { class: "marca sin-tacc" }, "Sin TACC") : null,
      pct > 0 ? el("span", { class: "marca oferta" }, `🔥 -${pct}%`) : null,
    ].filter(Boolean));
  }

  let detalle = null;
  if (abierto) {
    const enfocar = porEnfocar === p;
    detalle = el("div", { class: "detalle" },
      el("div", { class: "columnas" },
        el("div", {},
          campoTexto("Nombre", p, "nombre", { enfocar, alCambiar: (v) => { titulo.textContent = v || "Producto sin nombre"; } }),
          campoTexto("Descripción", p, "descripcion", {
            largo: true,
            placeholder: "Opcional. Ej.: De manteca, recién horneadas.",
            alCambiar: (v) => { if (!agotado) bajada.textContent = v; },
          }),
          bloqueTamanos(p),
          el("div", { class: "dos" },
            campoPrecio("Precio antes (para ponerlo en oferta)", p, "precio_anterior", { placeholder: "Opcional", alCambiar: () => dibujarMarcas() }),
            campoTexto("Etiqueta", p, "etiqueta", { lista: "etiquetas", placeholder: "Opcional. Ej.: Nuevo" })),
          el("small", { class: "ayuda" }, "Si ponés un “precio antes” más alto, el producto sale con el precio tachado, el sello de descuento y aparece también en Ofertas."),
          el("label", { class: "check destacar" },
            el("input", {
              type: "checkbox",
              checked: !!p.destacado,
              onchange: (e) => {
                if (e.target.checked) p.destacado = true;
                else delete p.destacado;
                marcar();
                dibujarMarcas();
              },
            }),
            " ⭐ Recomendado: mostrarlo en grande, primero en su categoría"),
          el("small", { class: "ayuda" }, "Usalo para lo que más te conviene vender (lo que deja más ganancia o lo más rico). Mejor 1 por categoría."),
          el("div", { class: "sin-tacc-config" },
            interruptor(!!p.sin_tacc, "Sin TACC (apto celíacos)", (on) => {
              if (on) p.sin_tacc = true;
              else delete p.sin_tacc;
              marcar();
              dibujarMarcas();
            }, "Sale con un sello verde “Sin TACC” y aparece al buscar “sin tacc” o “celíaco”"),
            el("small", { class: "ayuda" }, "Prendelo solo si se prepara sin contaminación con harina de trigo, avena, cebada o centeno."))),
        bloqueFoto(p, "foto", () => p.nombre, c.emoji || "🍽️", "Foto", () => FORMAS.producto(p))),
      el("div", { class: "acciones-producto" },
        el("label", { class: "mover-a" }, "Mover a ",
          el("select", {
            onchange: (e) => {
              const destino = datos.categorias[Number(e.target.value)];
              c.productos.splice(pi, 1);
              (destino.productos ||= []).push(p);
              marcar();
              dibujar();
              avisar(`“${p.nombre || "Producto"}” ahora está en ${destino.nombre}.`);
            },
          }, datos.categorias.map((otra, i) => el("option", { value: i, selected: i === ci }, `${otra.emoji || ""} ${otra.nombre || "Sin nombre"}`)))),
        botonesMover(c.productos, pi),
        el("button", {
          type: "button", class: "btn chico borrar",
          onclick: () => {
            if (!confirm(`¿Borrar “${p.nombre || "este producto"}” de la carta?\n\nSi solo se terminó, mejor marcalo como Agotado.`)) return;
            c.productos.splice(pi, 1);
            abiertos.delete(p);
            marcar();
            dibujar();
          },
        }, "🗑 Borrar producto")));
  }

  return el("article", { class: "producto" + (agotado ? " agotado" : "") + (abierto ? " abierto" : ""), hidden: !coincide(p) }, fila, detalle);
}

function tarjetaCategoria(c, ci) {
  const oculta = c.disponible === false;
  const productos = c.productos || (c.productos = []);
  const filtrando = $("#buscar").value.trim() !== "";
  const visibles = productos.filter(coincide).length;

  return el("section", { id: "cat-" + ci, class: "bloque categoria" + (oculta ? " oculta" : ""), hidden: filtrando && !visibles },
    el("div", { class: "cat-cabecera" },
      el("input", {
        class: "emoji", type: "text", value: c.emoji || "", list: "emojis", "aria-label": "Emoji de la categoría",
        title: "Emoji de la categoría (también se muestra en los productos sin foto). Con la tecla Windows + punto ves todos.",
        oninput: (e) => { const v = e.target.value.trim(); if (v) c.emoji = v; else delete c.emoji; marcar(); },
      }),
      el("input", {
        class: "cat-nombre", type: "text", value: c.nombre || "", placeholder: "Nombre de la categoría", "aria-label": "Nombre de la categoría",
        oninput: (e) => { c.nombre = e.target.value; marcar(); },
      }),
      el("span", { class: "cuenta" }, productos.length === 1 ? "1 producto" : `${productos.length} productos`),
      interruptor(!oculta, oculta ? "Oculta" : "Visible", (on) => {
        if (on) delete c.disponible;
        else c.disponible = false;
        marcar();
        dibujar();
      }, "Ocultar toda la categoría sin borrarla"),
      botonesMover(datos.categorias, ci),
      el("button", {
        type: "button", class: "btn chico borrar", title: "Borrar la categoría con todos sus productos",
        onclick: () => {
          const aviso = productos.length ? ` y sus ${productos.length} productos` : "";
          if (!confirm(`¿Borrar la categoría “${c.nombre || "sin nombre"}”${aviso}?`)) return;
          datos.categorias.splice(ci, 1);
          marcar();
          dibujar();
        },
      }, "🗑 Borrar")),
    el("div", { class: "productos" }, productos.map((p, pi) => tarjetaProducto(c, ci, p, pi))),
    el("button", {
      type: "button", class: "agregar",
      onclick: () => {
        const nuevo = { nombre: "" };
        productos.push(nuevo);
        abiertos.add(nuevo);
        porEnfocar = nuevo;
        $("#buscar").value = "";
        marcar();
        dibujar();
      },
    }, "+ Agregar producto"));
}

// ---------- Guía rápida y menú de la izquierda ----------

const GUIA_OCULTA = "editor-guia-oculta";
function guiaOculta() {
  try { return localStorage.getItem(GUIA_OCULTA) === "1"; } catch { return false; }
}

function bloqueGuia() {
  if (guiaOculta()) return null;
  return el("section", { class: "bloque guia" },
    el("div", { class: "guia-cabecera" },
      el("h2", {}, "Cómo se usa"),
      el("button", {
        type: "button", class: "link",
        onclick: () => { try { localStorage.setItem(GUIA_OCULTA, "1"); } catch { /* sin memoria del navegador */ } dibujar(); },
      }, "Ya entendí, ocultar")),
    EN_INTERNET
      ? el("ol", { class: "pasos" },
          el("li", {}, el("b", {}, "Cambiá lo que quieras: "), "precios, nombres, fotos, productos agotados."),
          el("li", {}, el("b", {}, "Tocá “Guardar y publicar”. "), "En 1 o 2 minutos lo ven los clientes en la carta."))
      : el("ol", { class: "pasos" },
          el("li", {}, el("b", {}, "Cambiá lo que quieras: "), "precios, nombres, fotos, productos agotados."),
          el("li", {}, el("b", {}, "Tocá “Guardar” "), "(arriba a la derecha). Queda guardado en esta notebook."),
          el("li", {}, el("b", {}, "Tocá “Publicar”. "), "En 1 o 2 minutos lo ven los clientes en el celular.")),
    el("ul", { class: "referencias" },
      el("li", {}, el("span", { class: "punto verde" }), el("b", {}, "En venta: "), "el producto se ve en la carta. Apagado = ", el("b", {}, "Agotado"), ": se esconde, pero no se borra."),
      el("li", {}, el("span", { class: "punto verde" }), el("b", {}, "Visible: "), "la categoría entera se ve en la carta. Apagado = ", el("b", {}, "Oculta"), "."),
      el("li", {}, el("span", { class: "punto marron" }), el("b", {}, "✏️ Editar: "), "abre todos los datos: descripción, foto, tamaños, oferta, recomendado.")));
}

function dibujarIndice() {
  const ir = (id) => (e) => {
    e.preventDefault();
    const destino = document.getElementById(id);
    if (!destino) return;
    if (destino.tagName === "DETAILS") { destino.open = true; negocioAbierto = true; }
    destino.scrollIntoView({ block: "start" });
  };
  const item = (id, emoji, texto, cuenta, extra = "") => el("a", { href: "#" + id, class: "indice-item" + extra, onclick: ir(id) },
    el("span", { class: "indice-emoji", "aria-hidden": "true" }, emoji),
    el("span", { class: "indice-texto" }, texto),
    cuenta != null ? el("span", { class: "indice-cuenta" }, String(cuenta)) : null);
  $("#indice").replaceChildren(
    el("span", { class: "indice-rotulo" }, "Ir a"),
    item("sec-negocio", "🏠", "Datos del local", null),
    item("sec-ofertas", "🔥", "Ofertas y combos", datos.ofertas.length),
    item("sec-sumas", "➕", "¿Le sumás algo?", datos.sugerencias.length),
    el("span", { class: "indice-rotulo" }, "Categorías"),
    ...datos.categorias.map((c, ci) => item("cat-" + ci, c.emoji || "🍽️", c.nombre || "Sin nombre", (c.productos || []).length, c.disponible === false ? " oculta" : "")));
}

function dibujar() {
  const y = window.scrollY;
  dibujarIndice();
  $("#contenido").replaceChildren(
    bloqueGuia(),
    bloqueNegocio(),
    bloqueOfertas(),
    bloqueSugerencias(),
    ...datos.categorias.map(tarjetaCategoria),
    el("button", {
      type: "button", class: "agregar categoria-nueva",
      onclick: () => {
        datos.categorias.push({ nombre: "Nueva categoría", emoji: "🍽️", productos: [] });
        marcar();
        dibujar();
        const nombres = document.querySelectorAll(".cat-nombre");
        nombres[nombres.length - 1].select();
      },
    }, "+ Agregar categoría"),
    EN_INTERNET ? pieInternet() : null);
  window.scrollTo(0, y);
  const campo = document.querySelector(".enfocar");
  if (campo) campo.focus();
  porEnfocar = null;
}

// ---------- Guardar y publicar ----------

const ORDEN = ["nombre", "descripcion", "precio", "variantes", "precio_anterior", "foto", "foto_ajuste", "etiqueta", "sin_tacc", "destacado", "disponible"];
const ORDEN_SUGERENCIA = ["nombre", "descripcion", "precio", "foto", "foto_ajuste", "disponible"];
const ORDEN_OFERTA = ["titulo", "descripcion", "precio", "precio_anterior", "foto", "foto_ajuste", "etiqueta", "dias", "desde", "hasta", "inicio", "fin", "activa"];

// Si no hay foto, tampoco queda cómo acomodarla.
function sinAjusteSuelto(obj, clave) {
  if (!obj[clave] || !ajusteValido(obj[claveAjuste(clave)])) delete obj[claveAjuste(clave)];
}

function limpiarOferta(o) {
  const r = {};
  for (const k of ORDEN_OFERTA) if (k in o) r[k] = o[k];
  for (const k of Object.keys(o)) if (!(k in r)) r[k] = o[k];
  for (const k of ["titulo", "descripcion", "etiqueta"]) if (typeof r[k] === "string") r[k] = r[k].trim();
  for (const k of ["descripcion", "etiqueta", "foto", "desde", "hasta", "inicio", "fin"]) if (!r[k]) delete r[k];
  sinAjusteSuelto(r, "foto");
  for (const k of ["precio", "precio_anterior"]) if (r[k] == null) delete r[k];
  if (!r.dias || !r.dias.length || r.dias.length === 7) delete r.dias;
  if (r.activa !== false) delete r.activa;
  return r;
}

function limpiarSugerencia(s) {
  const r = {};
  for (const k of ORDEN_SUGERENCIA) if (k in s) r[k] = s[k];
  for (const k of Object.keys(s)) if (!(k in r)) r[k] = s[k];
  for (const k of ["nombre", "descripcion"]) if (typeof r[k] === "string") r[k] = r[k].trim();
  for (const k of ["descripcion", "foto"]) if (!r[k]) delete r[k];
  sinAjusteSuelto(r, "foto");
  if (r.precio == null) delete r.precio;
  if (r.disponible !== false) delete r.disponible;
  return r;
}

// Copia prolija para menu.json: sin campos vacíos y en un orden fácil de leer.
function limpiarProducto(p) {
  const r = {};
  for (const k of ORDEN) if (k in p) r[k] = p[k];
  for (const k of Object.keys(p)) if (!(k in r)) r[k] = p[k];
  for (const k of ["nombre", "descripcion", "etiqueta"]) if (typeof r[k] === "string") r[k] = r[k].trim();
  for (const k of ["descripcion", "etiqueta", "foto"]) if (!r[k]) delete r[k];
  sinAjusteSuelto(r, "foto");
  for (const k of ["precio", "precio_anterior"]) if (r[k] == null) delete r[k];
  if (!r.destacado) delete r.destacado;
  if (r.variantes) {
    r.variantes = r.variantes.map((v) => {
      const o = { ...v, nombre: String(v.nombre || "").trim() };
      if (o.precio == null) delete o.precio;
      return o;
    });
    if (!r.variantes.length) delete r.variantes;
  }
  return r;
}

function preparar() {
  const copia = JSON.parse(JSON.stringify(datos));
  if (copia.negocio) for (const k of ["portada", "logo"]) sinAjusteSuelto(copia.negocio, k);
  copia.ofertas = (copia.ofertas || []).map(limpiarOferta);
  copia.sugerencias = (copia.sugerencias || []).map(limpiarSugerencia);
  if (!copia.sugerencias.length) delete copia.sugerencias;
  for (const c of copia.categorias) {
    c.nombre = String(c.nombre || "").trim();
    c.productos = (c.productos || []).map(limpiarProducto);
  }
  return copia;
}

function revisar(d) {
  const errores = [];
  const sinPrecio = [];
  d.ofertas.forEach((o, i) => {
    const nombre = o.titulo ? `La oferta “${o.titulo}”` : `La oferta número ${i + 1}`;
    if (!o.titulo) errores.push(`${nombre} no tiene nombre. Escribile uno o borrala.`);
    if (o.precio == null) errores.push(`${nombre} no tiene precio.`);
    if (o.desde && o.hasta && o.desde === o.hasta) errores.push(`${nombre} empieza y termina a la misma hora.`);
    if (o.inicio && o.fin && o.inicio > o.fin) errores.push(`${nombre} termina antes de empezar: revisá las fechas.`);
  });
  (d.sugerencias || []).forEach((s, i) => {
    const nombre = s.nombre ? `“${s.nombre}” (en ¿Le sumás algo?)` : `El agregado número ${i + 1} de “¿Le sumás algo?”`;
    if (!s.nombre) errores.push(`${nombre} no tiene nombre. Escribile uno o borralo.`);
    if (s.precio == null) errores.push(`${nombre} no tiene precio: sin precio no se puede sumar al pedido.`);
  });
  d.categorias.forEach((c, ci) => {
    const nombreCat = c.nombre || `la categoría número ${ci + 1}`;
    if (!c.nombre) errores.push(`La categoría número ${ci + 1} no tiene nombre.`);
    for (const p of c.productos) {
      if (!p.nombre) errores.push(`Hay un producto sin nombre en ${nombreCat}. Escribile un nombre o borralo.`);
      for (const v of p.variantes || []) if (!v.nombre) errores.push(`“${p.nombre}” tiene un tamaño sin nombre.`);
      if (p.nombre && p.precio == null && !(p.variantes || []).some((v) => v.precio != null)) sinPrecio.push(p.nombre);
    }
  });
  return { errores, sinPrecio };
}

// "07/12/2026 18:05"
function fechaHora(t = new Date()) {
  const dos = (n) => String(n).padStart(2, "0");
  return `${dos(t.getDate())}/${dos(t.getMonth() + 1)}/${t.getFullYear()} ${dos(t.getHours())}:${dos(t.getMinutes())}`;
}

async function guardar() {
  if (guardando) return false;
  const limpio = preparar();
  const { errores, sinPrecio } = revisar(limpio);
  if (errores.length) {
    mostrarDialogo("Falta completar algo", el("ul", {}, errores.map((t) => el("li", {}, t))));
    return false;
  }
  guardando = true;
  actualizarEstado();
  try {
    if (EN_INTERNET) {
      limpio.actualizado = hoyISO(new Date());
      await Nube.guardar(JSON.stringify(limpio, null, 2) + "\n", `Carta actualizada ${fechaHora()} (desde el celular)`);
      datos.actualizado = limpio.actualizado;
      sinGuardar = false;
      sinPublicar = false;
      avisar(sinPrecio.length
        ? `✓ Publicado. Sin precio (en la carta dice “Consultar”): ${sinPrecio.join(", ")}.`
        : "✓ Publicado. En 1 o 2 minutos se ve en la carta.");
      return true;
    }
    const r = await pedir("/api/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(limpio),
    });
    datos.actualizado = r.actualizado;
    sinGuardar = false;
    sinPublicar = true;
    avisar(sinPrecio.length
      ? `Guardado. Sin precio (en la carta dice “Consultar”): ${sinPrecio.join(", ")}.`
      : "Guardado. Para verlo, recargá la pestaña de la carta.");
    return true;
  } catch (e) {
    if (e.codigo === "conflicto") avisarConflicto();
    else if (e.codigo === 401) pedirLlaveDeNuevo(e.message);
    else avisar(e.message, "error");
    return false;
  } finally {
    guardando = false;
    actualizarEstado();
  }
}

// Desde el celular: alguien publicó otra carta (notebook u otro celular) mientras se editaba.
function avisarConflicto() {
  mostrarDialogo("La carta cambió desde otro lado",
    el("p", {}, "Mientras editabas, se publicaron cambios desde la notebook u otro celular. Para no borrarlos, no guardé lo tuyo."),
    el("p", {}, "Tocá “Traer la carta nueva” y volvé a hacer tu cambio (lo que no se guardó se pierde)."),
    el("button", { type: "button", class: "btn principal", onclick: () => { sinGuardar = false; location.reload(); } }, "Traer la carta nueva"));
}

async function publicarCarta() {
  if (sinGuardar && !(await guardar())) return;
  const boton = $("#publicar");
  boton.disabled = true;
  $("#dialogo-cerrar").disabled = true;
  mostrarDialogo("Publicando…", el("p", {}, "Subiendo la carta a internet. Puede tardar unos segundos."));
  try {
    const r = await pedir("/api/publicar", { method: "POST" });
    const detalle = el("details", {}, el("summary", {}, "Ver detalle"), el("pre", {}, r.informe));
    if (r.ok) {
      if (r.trajo) await releerCarta();
      mostrarDialogo("✓ Carta publicada",
        r.trajo ? el("p", {}, "También se sumaron los cambios que habías hecho desde el celular: ya los ves acá.") : null,
        el("p", {}, "En 1 o 2 minutos la ve todo el mundo. Si en el celular sigue la versión vieja, recargá la página."), detalle);
    } else if (r.informe.includes("todavía no está conectada")) {
      mostrarDialogo("Falta conectar con GitHub", el("p", {}, "Tus cambios quedaron guardados en la notebook, pero esta carpeta todavía no está conectada a GitHub, así que no se pueden subir a internet."), detalle);
    } else {
      mostrarDialogo("No se pudo publicar", el("p", {}, "Tus cambios quedaron guardados en la notebook. Revisá que haya internet y probá de nuevo."), detalle);
    }
  } catch (e) {
    mostrarDialogo("No se pudo publicar", el("p", {}, e.message));
  } finally {
    boton.disabled = false;
    $("#dialogo-cerrar").disabled = false;
    consultarPublicacion();
  }
}

// En la notebook, después de juntar lo publicado desde el celular: se vuelve a leer menu.json.
async function releerCarta() {
  try {
    const r = await fetch("/api/menu", { cache: "no-store" });
    if (!r.ok) return;
    cargarDatos(JSON.parse(await r.text()));
    abiertos.clear();
    dibujar();
  } catch { /* queda lo que se ve; al volver a abrir el editor se lee de nuevo */ }
}

// ---------- Versiones anteriores: volver a como estaba ----------
// Cada guardado queda en GitHub. Acá se elige una versión, se ve qué cambiaría y se carga en el editor:
// recién al tocar Guardar (o Guardar y publicar) queda en la carta. Así nada cambia sin querer.

function fechaVersion(iso) {
  const t = new Date(iso);
  if (isNaN(t)) return "";
  const dos = (n) => String(n).padStart(2, "0");
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const dia = mismoDia(t, hoy) ? "Hoy" : mismoDia(t, ayer) ? "Ayer"
    : `${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][t.getDay()]} ${t.getDate()}/${t.getMonth() + 1}${t.getFullYear() !== hoy.getFullYear() ? "/" + t.getFullYear() : ""}`;
  return `${dia} ${dos(t.getHours())}:${dos(t.getMinutes())}`;
}

function origenVersion(v) {
  if (v.id === "anterior") return "💻 Antes del último Guardar (sin publicar)";
  if (/celular/i.test(v.texto)) return "📱 Guardado desde el celular";
  if (/^Carta actualizada/.test(v.texto)) return "💻 Publicado desde la notebook";
  return "🛠 " + v.texto;
}

function precioTexto(p) {
  if (Array.isArray(p.variantes) && p.variantes.length) {
    return p.variantes.map((v) => `${v.nombre || "?"} $\u00a0${pesos(v.precio)}`).join(" / ");
  }
  return p.precio == null ? "sin precio" : `$\u00a0${pesos(p.precio)}`;
}

// Qué cambia en la carta si se vuelve de "actual" a "vieja" (en palabras, para el dueño).
function resumenCambios(actual, vieja) {
  const lista = [];
  const clave = (t) => String(t || "").trim().toLowerCase();
  const productos = (d) => {
    const m = new Map();
    for (const c of d.categorias || []) for (const p of c.productos || []) if (p && p.nombre) m.set(clave(p.nombre), p);
    return m;
  };
  const ahora = productos(actual);
  const antes = productos(vieja);
  for (const [k, p] of antes) {
    const hoy = ahora.get(k);
    if (!hoy) { lista.push(`Vuelve a la carta: ${p.nombre} (${precioTexto(p)})`); continue; }
    if (precioTexto(hoy) !== precioTexto(p)) lista.push(`${p.nombre}: ${precioTexto(hoy)} → ${precioTexto(p)}`);
    if ((hoy.disponible === false) !== (p.disponible === false)) lista.push(p.disponible === false ? `${p.nombre} queda agotado` : `${p.nombre} vuelve a estar en venta`);
    else if (JSON.stringify(hoy) !== JSON.stringify(p) && precioTexto(hoy) === precioTexto(p)) lista.push(`${p.nombre}: cambian descripción, foto u otros datos`);
  }
  for (const [k, p] of ahora) if (!antes.has(k)) lista.push(`Se saca de la carta: ${p.nombre}`);
  const ofertas = (d) => new Map((d.ofertas || []).filter((o) => o && o.titulo).map((o) => [clave(o.titulo), o]));
  const ofAhora = ofertas(actual);
  const ofAntes = ofertas(vieja);
  for (const [k, o] of ofAntes) {
    if (!ofAhora.has(k)) lista.push(`Vuelve la oferta: ${o.titulo}`);
    else if (JSON.stringify(ofAhora.get(k)) !== JSON.stringify(o)) lista.push(`Oferta ${o.titulo}: cambian precio, días u otros datos`);
  }
  for (const [k, o] of ofAhora) if (!ofAntes.has(k)) lista.push(`Se saca la oferta: ${o.titulo}`);
  const sinFecha = (n) => JSON.stringify(n || {});
  if (sinFecha(actual.negocio) !== sinFecha(vieja.negocio)) lista.push("Cambian datos del local (horario, WhatsApp, portada, letra…)");
  if (JSON.stringify(actual.sugerencias || []) !== JSON.stringify(vieja.sugerencias || [])) lista.push("Cambia “¿Le sumás algo?”");
  const cats = (d) => (d.categorias || []).map((c) => `${c.nombre}|${c.disponible === false}`).join(",");
  if (cats(actual) !== cats(vieja)) lista.push("Cambian las categorías (nombres, orden u ocultas)");
  return lista;
}

async function abrirVersiones() {
  mostrarDialogo("Volver a una versión anterior", el("p", {}, "Buscando las versiones guardadas…"));
  let versiones;
  try {
    versiones = EN_INTERNET ? await Nube.versiones() : (await pedir("/api/versiones")).versiones;
  } catch (e) {
    if (e.codigo === 401) return pedirLlaveDeNuevo(e.message);
    return mostrarDialogo("Volver a una versión anterior", el("p", {}, e.message || "No pude traer las versiones. Probá de nuevo."));
  }
  if (!versiones.length) {
    return mostrarDialogo("Volver a una versión anterior", el("p", {}, "Todavía no hay versiones guardadas para volver."));
  }
  mostrarDialogo("Volver a una versión anterior",
    el("p", { class: "ayuda" }, "Elegí cómo estaba la carta. Primero te muestro qué cambiaría; no se toca nada hasta que confirmes y guardes."),
    el("ul", { class: "versiones" }, versiones.map((v) => el("li", {},
      el("button", { type: "button", class: "version", onclick: () => verVersion(v) },
        el("strong", {}, fechaVersion(v.fecha)),
        el("span", {}, origenVersion(v)))))));
}

async function verVersion(v) {
  mostrarDialogo(`Versión de ${fechaVersion(v.fecha).toLowerCase()}`, el("p", {}, "Trayendo esa versión…"));
  let vieja;
  try {
    const texto = EN_INTERNET ? await Nube.version(v.id) : JSON.stringify(await pedir("/api/version?id=" + encodeURIComponent(v.id)));
    vieja = JSON.parse(texto);
    if (!vieja || !Array.isArray(vieja.categorias)) throw new Error("Esa versión está incompleta.");
  } catch (e) {
    return mostrarDialogo("No pude abrir esa versión", el("p", {}, e.message || "Probá de nuevo."),
      el("button", { type: "button", class: "btn", onclick: abrirVersiones }, "‹ Ver otras versiones"));
  }
  const actual = preparar();
  const cambios = resumenCambios(actual, vieja);
  const MAX = 12;
  const volverOtras = el("button", { type: "button", class: "btn", onclick: abrirVersiones }, "‹ Ver otras versiones");
  if (!cambios.length) {
    return mostrarDialogo(`Versión de ${fechaVersion(v.fecha).toLowerCase()}`,
      el("p", {}, "✓ Es igual a lo que tenés ahora en el editor: no hay nada para volver."), volverOtras);
  }
  mostrarDialogo(`Versión de ${fechaVersion(v.fecha).toLowerCase()}`,
    el("p", {}, el("b", {}, "Si volvés a esta versión, cambia esto:")),
    el("ul", { class: "cambios-version" },
      cambios.slice(0, MAX).map((t) => el("li", {}, t)),
      cambios.length > MAX ? el("li", {}, `…y ${cambios.length - MAX} cambios más.`) : null),
    sinGuardar ? el("p", { class: "ayuda alerta" }, "⚠ Tenés cambios sin guardar en el editor: se reemplazan por esta versión.") : null,
    el("div", { class: "botones-version" },
      el("button", {
        type: "button", class: "btn principal",
        onclick: () => {
          cargarDatos(vieja);
          abiertos.clear();
          marcar();
          dibujar();
          $("#dialogo").close();
          avisar(`Listo: cargaste la versión de ${fechaVersion(v.fecha).toLowerCase()}. Revisala y tocá “${$("#guardar").textContent}” para que quede en la carta.`);
        },
      }, "↶ Volver a esta versión"),
      volverOtras));
}

// ---------- Desde el celular: la llave de GitHub ----------

// Formulario para pegar la llave. Es de tipo contraseña: el iPhone ofrece guardarla en sus contraseñas.
function formularioLlave(alEntrar, mensajeError = "") {
  const error = el("p", { class: "ayuda alerta", role: "alert" }, mensajeError);
  const campo = el("input", {
    type: "password", name: "password", autocomplete: "current-password", required: true,
    autocapitalize: "off", spellcheck: false, placeholder: "github_pat_…",
  });
  const boton = el("button", { type: "submit", class: "btn principal" }, "Entrar");
  return el("form", {
    class: "form-llave",
    onsubmit: async (e) => {
      e.preventDefault();
      boton.disabled = true;
      boton.textContent = "Probando la llave…";
      error.textContent = "";
      try {
        await Nube.entrar(campo.value);
        alEntrar();
      } catch (err) {
        error.textContent = err.message;
        boton.disabled = false;
        boton.textContent = "Entrar";
      }
    },
  },
  el("input", { type: "text", name: "username", autocomplete: "username", value: "editor-carta", hidden: true, readonly: true }),
  el("label", { class: "campo" }, el("span", {}, "Pegá acá la llave"), campo),
  error,
  boton);
}

function botonCrearLlave() {
  return el("a", { class: "btn", href: Nube.crearLlave, target: "_blank", rel: "noopener" }, "🔑 Crear la llave en GitHub");
}

function pantallaLlave(mensajeError = "") {
  document.querySelectorAll(".acciones, .buscar, #estado, #indice").forEach((e) => { e.hidden = true; });
  $("#contenido").replaceChildren(el("section", { class: "bloque entrar" },
    el("h2", {}, "Editar la carta desde el celular"),
    el("p", {}, "La primera vez, este celular necesita una “llave” de GitHub para poder cambiar la carta. Se hace una sola vez y tarda 2 minutos."),
    el("ol", { class: "pasos" },
      el("li", {}, "Tocá ", el("b", {}, "Crear la llave en GitHub"), ". Si te lo pide, iniciá sesión en GitHub."),
      el("li", {}, "En ", el("b", {}, "Repository access"), " elegí ", el("b", {}, "Only select repositories"), " y marcá ", el("b", {}, Nube.repo), ". El resto ya viene completo."),
      el("li", {}, "Bajá hasta el final y tocá ", el("b", {}, "Generate token"), ". Copiá la llave que aparece (empieza con ", el("code", {}, "github_pat_"), ")."),
      el("li", {}, "Volvé acá, pegala abajo y tocá ", el("b", {}, "Entrar"), ".")),
    botonCrearLlave(),
    formularioLlave(() => location.reload(), mensajeError),
    el("p", { class: "ayuda" }, "La llave queda guardada solo en este celular y únicamente sirve para cambiar la carta. Dura un año: cuando venza, esta pantalla te pide una nueva. Si perdés el celular, borrala en GitHub (Settings → Developer settings → Personal access tokens).")));
}

// La llave se venció en medio de la edición: se pide otra sin perder los cambios.
function pedirLlaveDeNuevo(mensaje) {
  Nube.salir();
  mostrarDialogo("Hace falta una llave nueva",
    el("p", {}, mensaje + " Tus cambios siguen acá: hacé una llave nueva, pegala y se guarda solo."),
    botonCrearLlave(),
    formularioLlave(() => { $("#dialogo").close(); guardar(); }));
}

function pieInternet() {
  return el("p", { class: "pie" },
    "La llave de GitHub está guardada en este celular. ",
    el("button", {
      type: "button", class: "link",
      onclick: () => {
        if (sinGuardar && !confirm("Tenés cambios sin guardar y se van a perder. ¿Seguir?")) return;
        if (!confirm("¿Olvidar la llave en este celular? Para volver a editar desde acá vas a tener que pegarla de nuevo (o hacer una nueva).")) return;
        Nube.salir();
        sinGuardar = false;
        location.reload();
      },
    }, "Olvidar la llave en este celular"));
}

// ---------- Arranque ----------

function fallo(titulo, texto, ...extra) {
  $("#contenido").replaceChildren(el("div", { class: "bloque fallo" }, el("h2", {}, titulo), el("p", {}, texto), ...extra));
  // En internet (o con la notebook apagada) no queda ningún botón de editar a la vista.
  document.querySelectorAll(".acciones, .buscar, #estado, #indice").forEach((e) => { e.hidden = true; });
}

function cargarDatos(nuevos) {
  datos = nuevos;
  datos.negocio ||= {};
  datos.categorias ||= [];
  datos.ofertas ||= [];
  datos.sugerencias ||= [];
}

// En la notebook, antes de abrir: trae lo que se haya publicado desde el celular (si hay internet).
async function traerDelCelular() {
  $(".cargando").textContent = "Buscando cambios hechos desde el celular…";
  try {
    return await pedir("/api/traer", { method: "POST" });
  } catch {
    return null;
  }
}

async function iniciar() {
  for (const t of ETIQUETAS) $("#etiquetas").append(el("option", { value: t }));
  for (const t of ETIQUETAS_OFERTAS) $("#etiquetas-ofertas").append(el("option", { value: t }));
  for (const t of EMOJIS) $("#emojis").append(el("option", { value: t }));

  if (EN_INTERNET) {
    document.body.classList.add("en-internet");
    $("#publicar").hidden = true;
    $("#ver-qr").hidden = true;
    $("#ver-carta").href = Nube.urlCarta;
    $("#guardar").textContent = "Guardar y publicar";
    // Otra página no puede mostrar el editor adentro suyo para hacerte tocar botones.
    if (window.top !== window.self) return fallo("El editor no está disponible acá", "Abrilo directamente en el navegador.");
    if (!Nube.disponible) {
      return fallo("El editor no está disponible acá", "Desde internet, el editor solo funciona en la dirección de la carta en GitHub (…github.io).");
    }
    if (!Nube.tieneLlave()) return pantallaLlave();
  }

  let texto;
  let traido = null;
  try {
    if (EN_INTERNET) {
      $(".cargando").textContent = "Trayendo la carta…";
      texto = await Nube.cargar();
    } else {
      traido = await traerDelCelular();
      const r = await fetch("/api/menu", { cache: "no-store" });
      if (!r.ok) throw new Error();
      texto = await r.text();
    }
  } catch (e) {
    if (EN_INTERNET && e.codigo === 401) {
      Nube.salir();
      return pantallaLlave(e.message + " Hacé una nueva.");
    }
    if (EN_INTERNET) {
      return fallo("No pude traer la carta", e.message,
        el("button", { type: "button", class: "btn principal", onclick: () => location.reload() }, "Probar de nuevo"));
    }
    fallo("El editor no está disponible acá", "La carta solo se puede editar desde la notebook del local (acceso “Editar carta” del escritorio) o desde el celular, con la dirección de la carta en internet terminada en /editar.");
    return;
  }
  try {
    cargarDatos(JSON.parse(texto));
  } catch {
    fallo("menu.json quedó mal escrito", "Alguien lo cambió a mano y le falta una coma, comilla o llave. Abrí “Carta y QR”: la ventana negra dice en qué línea está el error. Si no, en la carpeta hay una copia anterior llamada menu.anterior.json.");
    return;
  }
  dibujar();
  actualizarEstado();
  consultarPublicacion();
  if (traido && traido.estado === "traido") {
    avisar("✓ Se trajeron los cambios que hiciste desde el celular.");
  } else if (traido && traido.estado === "pendiente") {
    mostrarDialogo("Hay cambios hechos desde el celular",
      el("p", {}, "Desde el celular se publicaron cambios, pero acá tenés cambios guardados que todavía no publicaste, así que no los traje para no mezclar."),
      el("p", {}, el("b", {}, "Tocá “Publicar”: "), "se juntan los dos. Si cambiaste lo mismo en los dos lados (por ejemplo, el precio del mismo producto), queda lo de la notebook."));
  }
  // Si queda abierto, el estado de las ofertas ("Se ve ahora", "Hoy desde…") se actualiza solo.
  setInterval(() => {
    if (!document.activeElement || document.activeElement === document.body) dibujar();
  }, 60000);

  $("#guardar").addEventListener("click", guardar);
  $("#publicar").addEventListener("click", publicarCarta);
  $("#versiones").addEventListener("click", abrirVersiones);
  $("#buscar").addEventListener("input", dibujar);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (sinGuardar) guardar();
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (sinGuardar) e.preventDefault();
  });
}

iniciar();
