// Editor desde el celular (o cualquier navegador con internet): guarda la carta directo en GitHub, sin la notebook.
// Se usa cuando el editor se abre desde internet (https://<usuario>.github.io/<repo>/editar/).
// Para guardar hace falta una "llave" de GitHub (token) que solo puede cambiar este repositorio:
// queda guardada en ese celular y no se manda a ningún otro lado.
// En la notebook (localhost) no se usa: ahí el editor habla con herramientas/servidor.mjs.
"use strict";

const Nube = (() => {
  const API = "https://api.github.com";
  const CLAVE = "editor-carta-llave";
  const activo = !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

  // La carta está en <usuario>.github.io/<repo>/ y el editor en herramientas/editor/ adentro.
  const base = new URL("../../", location.href);
  const dueno = (/^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname) || [])[1] || "";
  const repo = base.pathname.split("/").filter(Boolean)[0] || (dueno ? `${dueno}.github.io` : "");
  const disponible = Boolean(dueno && repo);
  const ruta = `/repos/${dueno}/${repo}`;

  // Formulario de GitHub ya completo: nombre, 1 año y permiso para cambiar archivos. El repositorio se elige ahí.
  const crearLlave = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({
    name: "Editor de la carta (celular)",
    description: `Para cambiar la carta (${repo}) desde el celular.`,
    expires_in: "366",
    contents: "write",
  });

  function leerLlave() {
    try { return localStorage.getItem(CLAVE) || ""; } catch { return ""; }
  }

  let llave = leerLlave();
  let rama = "";
  let commitBase = ""; // versión de GitHub de la que salió lo que se está editando
  let menuBase = ""; // menu.json en esa versión: si cambia, alguien publicó desde otro lado
  const enGitHub = new Set(); // archivos que ya están (para no repetir nombres de fotos)
  const fotos = new Map(); // "fotos/x.jpg" -> { blob, url, subida }

  function error(mensaje, codigo) {
    const e = new Error(mensaje);
    e.codigo = codigo;
    return e;
  }

  async function gh(camino, { method = "GET", body } = {}) {
    let r;
    try {
      r = await fetch(API + camino, {
        method,
        cache: "no-store",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: "Bearer " + llave,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw error("No hay conexión con GitHub. Revisá que el celular tenga internet y probá de nuevo.", "red");
    }
    let datos = null;
    try { datos = await r.json(); } catch { /* respuesta sin datos */ }
    if (r.ok) return datos;
    if (r.status === 401) {
      throw error("La llave guardada en este celular ya no sirve (se venció o la borraste en GitHub).", 401);
    }
    if (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0") {
      throw error("GitHub pide esperar unos minutos. Probá de nuevo más tarde.", 429);
    }
    if (r.status === 403 || r.status === 404) {
      throw error(`La llave no tiene permiso para cambiar la carta. Hacé una nueva y elegí el repositorio “${repo}”.`, 403);
    }
    throw error(`GitHub respondió con un error (${r.status}). Probá de nuevo en un rato.`, r.status);
  }

  function textoDeBase64(b64) {
    const binario = atob(String(b64).replace(/\s/g, ""));
    return new TextDecoder().decode(Uint8Array.from(binario, (c) => c.charCodeAt(0)));
  }

  function base64DeBlob(blob) {
    return new Promise((ok, mal) => {
      const lector = new FileReader();
      lector.onload = () => ok(String(lector.result).split(",")[1]);
      lector.onerror = () => mal(error("No pude leer la foto."));
      lector.readAsDataURL(blob);
    });
  }

  async function ultimaVersion() {
    return (await gh(`${ruta}/git/ref/heads/${rama}`)).object.sha;
  }

  async function arbolDe(commit) {
    return (await gh(`${ruta}/git/commits/${commit}`)).tree.sha;
  }

  // Prueba la llave y la guarda en este celular. Para ver si puede escribir, le pide a GitHub
  // guardar un texto suelto de prueba (no cambia la carta ni queda a la vista).
  async function entrar(texto) {
    const nueva = String(texto || "").trim();
    if (!/^(github_pat_|ghp_)\w{20,}$/.test(nueva)) {
      throw error("Eso no parece una llave de GitHub. Tiene que empezar con github_pat_ (copiala completa).");
    }
    const anterior = llave;
    llave = nueva;
    try {
      await gh(ruta);
      await gh(`${ruta}/git/blobs`, { method: "POST", body: { content: "prueba de permiso del editor\n", encoding: "utf-8" } });
    } catch (e) {
      llave = anterior;
      if (e.codigo === 401) throw error("Esa llave no sirve: puede estar mal copiada o vencida. Copiala de nuevo completa.", 401);
      throw e;
    }
    try {
      localStorage.setItem(CLAVE, nueva);
    } catch {
      throw error("Este navegador no deja guardar la llave (¿pestaña privada?). Abrí el editor en una pestaña normal.");
    }
  }

  function salir() {
    llave = "";
    try { localStorage.removeItem(CLAVE); } catch { /* sin memoria del navegador */ }
  }

  // Trae menu.json tal como está publicado ahora en GitHub.
  async function cargar() {
    rama = (await gh(ruta)).default_branch;
    commitBase = await ultimaVersion();
    const arbol = await gh(`${ruta}/git/trees/${await arbolDe(commitBase)}?recursive=1`);
    enGitHub.clear();
    for (const e of arbol.tree) if (e.type === "blob") enGitHub.add(e.path);
    const menu = arbol.tree.find((e) => e.path === "menu.json");
    if (!menu) throw error("No encuentro menu.json en GitHub.");
    menuBase = menu.sha;
    return textoDeBase64((await gh(`${ruta}/git/blobs/${menu.sha}`)).content);
  }

  // Versiones anteriores de menu.json publicadas en GitHub (para "Volver a una versión"). Solo lee.
  async function versiones() {
    if (!rama) rama = (await gh(ruta)).default_branch;
    const lista = await gh(`${ruta}/commits?path=menu.json&sha=${encodeURIComponent(rama)}&per_page=40`);
    return lista.map((c) => ({ id: c.sha, fecha: (c.commit.author || c.commit.committer || {}).date, texto: c.commit.message.split("\n")[0] }));
  }

  async function version(id) {
    if (!/^[0-9a-f]{40}$/.test(id)) throw error("Esa versión no existe.");
    return textoDeBase64((await gh(`${ruta}/contents/menu.json?ref=${id}`)).content);
  }

  // ---------- Fotos: se achican en el celular, igual que en la notebook ----------

  // "Café con Leche" -> "cafe-con-leche" (igual que herramientas/optimizar.mjs)
  function nombreLimpio(texto) {
    return String(texto || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "foto";
  }

  function nombreLibre(nombre, extension) {
    let camino = `fotos/${nombre}.${extension}`;
    for (let n = 2; enGitHub.has(camino) || fotos.has(camino); n++) camino = `fotos/${nombre}-${n}.${extension}`;
    return camino;
  }

  // Máximo 800 px (portada 1400) y unos 200 KB. WebP si el navegador sabe hacerlo; si no (iPhone), JPG.
  // El logo, si no se puede WebP, va en PNG para no perder el fondo transparente.
  async function achicar(archivo, { ancho = 800, limite = 200 * 1024, transparente = false } = {}) {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    try {
      img.src = url;
      await img.decode();
    } catch {
      throw error("No puedo abrir esa foto. Elegila desde Fotos (no desde Archivos) o mandá otra.");
    } finally {
      URL.revokeObjectURL(url);
    }
    const escala = Math.min(1, ancho / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * escala));
    const h = Math.max(1, Math.round(img.naturalHeight * escala));
    // Se achica de a la mitad: de una sola vez la foto queda con serrucho.
    let fuente = img;
    let fw = img.naturalWidth;
    let fh = img.naturalHeight;
    while (fw / 2 >= w) {
      const paso = document.createElement("canvas");
      paso.width = Math.round(fw / 2);
      paso.height = Math.round(fh / 2);
      paso.getContext("2d").drawImage(fuente, 0, 0, paso.width, paso.height);
      fuente = paso;
      fw = paso.width;
      fh = paso.height;
    }
    const lienzo = document.createElement("canvas");
    lienzo.width = w;
    lienzo.height = h;
    const ctx = lienzo.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(fuente, 0, 0, w, h);

    const codificar = (tipo, calidad) => new Promise((ok) => lienzo.toBlob(ok, tipo, calidad));
    let tipo = "image/webp";
    let blob = await codificar(tipo, 0.8);
    if (!blob || blob.type !== tipo) {
      tipo = transparente ? "image/png" : "image/jpeg";
      blob = await codificar(tipo, 0.8);
    }
    for (let calidad = 0.7; blob && tipo !== "image/png" && blob.size > limite && calidad >= 0.4; calidad -= 0.1) {
      blob = await codificar(tipo, calidad);
    }
    if (!blob) throw error("No pude achicar la foto. Probá con otra.");
    return { blob, extension: { "image/webp": "webp", "image/png": "png" }[tipo] || "jpg" };
  }

  async function prepararFoto(archivo, nombre) {
    const limpio = nombreLimpio(nombre);
    const opciones = limpio === "portada" ? { ancho: 1400, limite: 240 * 1024 } : limpio === "logo" ? { transparente: true } : {};
    const { blob, extension } = await achicar(archivo, opciones);
    const camino = nombreLibre(limpio, extension);
    fotos.set(camino, { blob, url: URL.createObjectURL(blob), subida: false });
    return { foto: camino, kb: Math.round(blob.size / 1024) };
  }

  // Las fotos recién subidas todavía no están en la carta publicada: se muestran desde el celular.
  function urlFoto(src) {
    const f = fotos.get(src);
    return f ? f.url : new URL(src, base).href;
  }

  // ---------- Guardar = publicar (un solo paso en GitHub) ----------

  async function guardar(texto, mensaje) {
    // Si mientras editabas alguien publicó otra carta (desde la notebook u otro celular), no se pisa.
    const padre = await ultimaVersion();
    const arbolPadre = await arbolDe(padre);
    if (padre !== commitBase) {
      const raiz = await gh(`${ruta}/git/trees/${arbolPadre}`);
      const menu = raiz.tree.find((e) => e.path === "menu.json");
      if (!menu || menu.sha !== menuBase) throw error("La carta cambió desde otro lado.", "conflicto");
    }

    const nuevas = [...fotos].filter(([camino, f]) => !f.subida && texto.includes(JSON.stringify(camino)));
    const cambios = [];
    for (const [camino, f] of nuevas) {
      const b = await gh(`${ruta}/git/blobs`, { method: "POST", body: { content: await base64DeBlob(f.blob), encoding: "base64" } });
      cambios.push({ path: camino, mode: "100644", type: "blob", sha: b.sha });
    }
    cambios.push({ path: "menu.json", mode: "100644", type: "blob", content: texto });

    const arbol = await gh(`${ruta}/git/trees`, { method: "POST", body: { base_tree: arbolPadre, tree: cambios } });
    const commit = await gh(`${ruta}/git/commits`, { method: "POST", body: { message: mensaje, tree: arbol.sha, parents: [padre] } });
    try {
      await gh(`${ruta}/git/refs/heads/${rama}`, { method: "PATCH", body: { sha: commit.sha, force: false } });
    } catch (e) {
      // Alguien publicó justo en ese segundo.
      if (e.codigo === 409 || e.codigo === 422) throw error("La carta cambió desde otro lado.", "conflicto");
      throw e;
    }
    commitBase = commit.sha;
    menuBase = ((arbol.tree || []).find((e) => e.path === "menu.json") || {}).sha || "";
    for (const [camino, f] of nuevas) {
      f.subida = true;
      enGitHub.add(camino);
    }
  }

  return {
    activo,
    disponible,
    repo,
    urlCarta: base.href,
    crearLlave,
    tieneLlave: () => Boolean(llave),
    entrar,
    salir,
    cargar,
    prepararFoto,
    urlFoto,
    guardar,
    versiones,
    version,
  };
})();
