// Sube los cambios a GitHub: la carta publicada se actualiza sola en 1 o 2 minutos.
// Uso: doble clic en PUBLICAR.bat (o "npm run publicar"), o el botón "Publicar" del editor.
// Antes de subir, trae lo que se haya publicado desde el celular (editor en internet) y lo junta con lo de acá.
import { execFile, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RAIZ, revisarMenu, urlPublica } from "./revisar-menu.mjs";
import { actualizarMetas } from "./metas.mjs";

// Devuelve true si quedó publicado. "escribir" recibe cada línea del informe.
// Con "enVentana" los mensajes de Git se ven en la ventana negra; si no, se juntan en el informe.
// En "resultado.trajo" queda cuántos cambios hechos desde el celular se juntaron (0 si ninguno).
export async function publicar(escribir = console.log, enVentana = true, resultado = {}) {
  resultado.trajo = 0;
  function git(args, mostrar = false) {
    const r = spawnSync("git", args, { cwd: RAIZ, encoding: "utf8", stdio: mostrar && enVentana ? "inherit" : "pipe" });
    if (r.error) throw new Error("No encuentro Git instalado en esta notebook.");
    if (mostrar && !enVentana) escribir(((r.stdout || "") + (r.stderr || "")).trim());
    return r;
  }
  function cortar(mensaje) {
    escribir("\n  ⚠  " + mensaje + "\n");
    return false;
  }

  try {
    if (!(await revisarMenu(escribir))) return cortar("No publico nada hasta que menu.json esté bien escrito.");

    if (git(["remote", "get-url", "origin"]).status !== 0) {
      return cortar("Esta carpeta todavía no está conectada a un repositorio de GitHub.");
    }

    // Por si menu.json se cambió a mano: la vista previa al compartir tiene que coincidir con la carta.
    await actualizarMetas().catch((e) => escribir("  (No pude actualizar la vista previa para compartir: " + e.message + ")"));

    git(["add", "-A"]);
    const cambios = git(["status", "--porcelain"]).stdout.trim();
    if (cambios) {
      const ahora = new Date();
      const dos = (n) => String(n).padStart(2, "0");
      const cuando = `${dos(ahora.getDate())}/${dos(ahora.getMonth() + 1)}/${ahora.getFullYear()} ${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`;
      escribir("\n  Cambios a publicar:");
      escribir(cambios.split("\n").map((l) => "   " + l).join("\n"));
      if (git(["commit", "-q", "-m", `Carta actualizada ${cuando}`]).status !== 0) return cortar("No pude guardar los cambios.");
    } else {
      escribir("\n  No hay cambios nuevos desde la última vez. Me aseguro de que esté todo subido.");
    }

    // Lo publicado desde el celular se trae y se junta con lo de acá antes de subir.
    escribir("\n  Buscando cambios publicados desde el celular…");
    if (git(["fetch", "--quiet", "origin"]).status !== 0) {
      return cortar("No me pude conectar con GitHub. Revisá que haya internet y volvé a intentar.");
    }
    const atras = Number(git(["rev-list", "--count", "HEAD..@{u}"]).stdout.trim()) || 0;
    if (atras > 0) {
      const antes = git(["rev-parse", "HEAD"]).stdout.trim();
      escribir(`  Hay ${atras === 1 ? "1 publicación" : atras + " publicaciones"} desde el celular: las junto con lo de acá.`);
      // Si en los dos lados se cambió lo mismo (ej. el precio del mismo producto), queda lo de la notebook (es lo último).
      if (git(["rebase", "-X", "theirs", "@{u}"]).status !== 0) {
        git(["rebase", "--abort"]);
        return cortar("No pude juntar los cambios del celular con los de acá. No se perdió nada y no se publicó: avisá para revisarlo.");
      }
      if (!(await revisarMenu(() => {}))) {
        git(["reset", "--hard", antes]);
        return cortar("Al juntar los cambios del celular con los de acá, menu.json quedó mal. Lo dejé como estaba en la notebook y no se publicó nada: avisá para revisarlo.");
      }
      resultado.trajo = atras;
      // La vista previa para compartir tiene que coincidir con la carta ya juntada.
      await actualizarMetas().catch((e) => escribir("  (No pude actualizar la vista previa para compartir: " + e.message + ")"));
      git(["add", "-A"]);
      if (git(["status", "--porcelain"]).stdout.trim()) git(["commit", "-q", "-m", "Vista previa para compartir actualizada"]);
    }

    escribir("\n  Subiendo a GitHub… (la primera vez se abre una ventana para iniciar sesión)\n");
    if (git(["push", "-u", "origin", "HEAD"], true).status !== 0) {
      return cortar("No se pudo subir a GitHub. Revisá que haya internet y volvé a intentar.");
    }
  } catch (e) {
    return cortar(e.message);
  }

  const url = await urlPublica();
  escribir("\n  ✓ Publicado. En 1 o 2 minutos la carta se actualiza" + (url ? " en:\n    " + url : "."));
  escribir("    (Si en el celular ves la versión vieja, recargá la página.)\n");
  return true;
}

// Al abrir el editor en la notebook: trae lo publicado desde el celular, si se puede sin mezclar nada.
// "traido" = se trajo; "pendiente" = acá hay cambios sin publicar (Publicar los junta);
// "al-dia", "sin-internet" o "sin-github" = no había nada para traer o no se pudo mirar.
export async function traerCambios() {
  const git = (args) => new Promise((ok) => {
    execFile("git", args, { cwd: RAIZ, windowsHide: true, timeout: 15000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
      (error, stdout) => ok({ ok: !error, salida: String(stdout || "").trim() }));
  });
  if (!(await git(["remote", "get-url", "origin"])).ok) return { estado: "sin-github" };
  if (!(await git(["fetch", "--quiet", "origin"])).ok) return { estado: "sin-internet" };
  const atras = Number((await git(["rev-list", "--count", "HEAD..@{u}"])).salida) || 0;
  if (!atras) return { estado: "al-dia" };
  if (!(await git(["merge", "--ff-only", "--quiet", "@{u}"])).ok) return { estado: "pendiente", cambios: atras };
  console.log(atras === 1 ? "  ✓ Se trajo 1 publicación hecha desde el celular." : `  ✓ Se trajeron ${atras} publicaciones hechas desde el celular.`);
  return { estado: "traido", cambios: atras };
}

// Doble clic en PUBLICAR.bat
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!(await publicar())) process.exitCode = 1;
}
