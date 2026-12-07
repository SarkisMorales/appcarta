# Carta digital

Carta para celular que se abre escaneando un QR. Sitio estático: no tiene servidor ni base de datos.

## Uso de todos los días (accesos del escritorio)

1. **Editar carta**: abre el editor en el navegador. Cambiás precios, fotos, productos agotados, etc. y tocás **Guardar**.
2. Tocás **Ver carta** (arriba en el editor) para mirar cómo quedó.
3. Tocás **Publicar**: en 1 o 2 minutos la ve todo el mundo.

Los clientes no pueden cambiar nada: la carta publicada es solo de lectura, y el celular conectado al WiFi del local
tampoco puede abrir el editor de la notebook.
Antes de cada guardado en la notebook queda una copia de lo anterior en `menu.anterior.json` (no se publica).

## Editar desde el celular (iPhone)

Dirección: **https://sarkismorales.github.io/appcarta/editar** (no hace falta la notebook prendida, solo internet).

- La primera vez pide una **llave de GitHub**: el botón "Crear la llave en GitHub" abre el formulario ya completo;
  solo hay que elegir el repositorio `appcarta`, tocar "Generate token", copiar la llave y pegarla. Queda guardada
  en ese celular, solo sirve para cambiar la carta y dura un año (cuando vence, el editor pide otra).
- Conviene agregarlo a la pantalla de inicio (Safari → Compartir → "Agregar a pantalla de inicio") y pegar la llave
  desde ahí: queda como una app más.
- Tiene todo lo del editor de la notebook. La diferencia: **"Guardar y publicar"** es un solo botón (lo ven los
  clientes en 1 o 2 minutos). Las fotos se achican en el celular (JPG en el iPhone).
- Si mientras editabas se publicó algo desde la notebook, no pisa nada: avisa y trae la carta nueva.
- La notebook, al abrir el editor, trae sola lo que se cambió desde el celular. Si tenía cambios sin publicar,
  **Publicar** junta las dos cosas (si se cambió lo mismo en los dos lados, queda lo de la notebook).
- La vista previa al compartir el link por WhatsApp se actualiza la próxima vez que publiques desde la notebook.
- Si perdés el celular: en GitHub, Settings → Developer settings → Personal access tokens, borrá la llave.

## Herramientas para vender más (todo desde el editor)

- **Ofertas y combos** (bloque 🔥 del editor): salen arriba de todo, grandes y con foto, con el sello de descuento
  (ej. "-20%") y el precio normal tachado. Elegís **días**, **horario** y **fechas**: se prenden y apagan solas.
  Antes de que empiecen se ven con "Hoy desde las 16 h". Se pueden **pausar** sin borrarlas.
- **Precio antes** en un producto: sale tachado, con el sello de descuento, y el producto aparece también en Ofertas.
- **⭐ Recomendado**: el producto se ve en grande, primero en su categoría. Usalo para lo que más te conviene vender
  (mejor uno por categoría).
- **Mi pedido**: los clientes tocan "+" y arman su pedido con el total. Lo pueden mostrar al mozo en pantalla grande.
  La carta les sugiere sumar algo más ("Va bien con…", "¿Le sumás algo?").
- **¿Le sumás algo?** (bloque ➕ del editor): elegís vos qué se ofrece al abrir "Mi pedido" (extra queso, papas,
  salsas…). Eso aparece solo ahí, no en la carta, y en el orden que lo pongas. Si la lista está vacía, la carta sugiere sola.
- **Pedir por WhatsApp** (Datos del local → Pedidos): el pedido te llega escrito a tu WhatsApp, con nombre, total
  y aclaraciones. Si hacés envíos, también pide la dirección. Viene apagado: lo prendés cuando quieras.
- **Para comer acá o para retirar**: antes de mandar el pedido por WhatsApp, el cliente tiene que elegirlo (y la dirección,
  si hacés envíos). Te llega escrito en el mensaje y sale en la pantalla para el mozo.
- **Horario con días y horas** (Datos del local → "Cargar días y horas"): la carta muestra "Abierto · cierra a las 23 h" o
  "Cerrado · abre mañana a las 7 h", y cerrado no deja mandar pedidos por WhatsApp. Se pueden cargar varios horarios
  (mañana y tarde) y horarios que pasan la medianoche. Usa la hora argentina aunque el celular del cliente esté en otra zona.
- **Sin TACC**: botón en cada producto (al tocar Editar). Sale un sello verde y aparece al buscar "sin tacc" o "celíaco".
- Si un cliente tenía en su pedido una oferta que terminó o algo que se agotó, la carta lo saca y le avisa qué fue.
- **↶ Versiones** (arriba en el editor; en el celular es la flecha): muestra las versiones guardadas, qué cambiaría si volvés
  a una y la carga en el editor. Recién queda en la carta cuando tocás Guardar (o Guardar y publicar).
- **Portada, logo y medios de pago**: en Datos del local.
- **Al compartir el link** por WhatsApp o Instagram aparece una tarjeta con foto, nombre y descripción. Se arma sola al guardar.
- **Buscador** (lupa) y botón **Compartir** en la carta.

Para ver cómo se ve la carta en otro momento (por ejemplo, a la hora de una oferta), agregá al final de la dirección
`?ahora=2026-11-02T18:30` (año-mes-día, T, hora:minutos).

**Acomodar una foto**: al subirla se abre sola la ventana "Acomodar foto" (después, botón **↔ Acomodar** o clic sobre la foto).
Arrastrás la foto para moverla y con la ruedita del mouse o la barra la acercás o alejás; abajo ves cómo queda en
cada lugar de la carta. El archivo no se toca: en `menu.json` queda `"foto_ajuste"` (o `"portada_ajuste"` / `"logo_ajuste"`).

Las fotos que empiezan con `prueba-` (en `fotos/`) son fotos de uso libre (CC0) para probar cómo se ve.
Cuando puedas, cambialas por fotos de tus productos: la gente compra lo que ve.

## Respaldo

Hay una copia de cómo estaba todo antes de la mejora del 30/10/2026: en GitHub (versión
`respaldo-antes-de-mejoras-2026-10-30`), en OneDrive (`Documentos\Respaldos carta digital`) y en `C:\appcarta\respaldos`.
Ahí mismo está `COMO-RESTAURAR.txt` con los pasos para volver atrás.

## Qué es cada archivo

| Archivo | Para qué sirve | ¿Lo tocás? |
|---|---|---|
| `EDITAR-CARTA.bat` | Abre el editor (acceso "Editar carta") | **Doble clic, es lo que más vas a usar** |
| `menu.json` | Productos, precios, fotos, categorías y datos del local | Lo cambia el editor; a mano solo si sabés |
| `fotos/` | Fotos ya optimizadas (WebP, 800 px) | Agregás fotos acá |
| `fotos-originales/` | Dejás acá las fotos del celular para achicarlas | Sí |
| `qr.config.json` | La dirección a la que apunta el QR | Una sola vez |
| `VER-CARTA.bat` | Abre el navegador con el QR para escanear y el botón para ver la carta | Doble clic |
| `PUBLICAR.bat` | Sube los cambios a GitHub: la carta publicada se actualiza en 1-2 minutos | Doble clic |
| `OPTIMIZAR-FOTOS.bat` | Pasa las fotos de `fotos-originales` a `fotos` (WebP, 800 px, ~200 KB). Con el editor no hace falta: ahí se achican solas | Doble clic |
| `GENERAR-QR.bat` | Crea `qr/carta-qr.png` y `qr/carta-qr.svg` | Doble clic |
| `index.html`, `estilos.css`, `carta.js` | El diseño y el funcionamiento | No hace falta |
| `herramientas/` | Los programas que usan los .bat (y el editor, que también se usa desde el celular) | No |
| `editar/` | La dirección corta del editor para el celular (…/appcarta/editar) | No |

Necesita Node instalado (ya lo tenés en la notebook por Crystal).

## Cómo escribir un producto en `menu.json` a mano (si no usás el editor)

```json
{
  "nombre": "Tostado de jamón y queso",
  "descripcion": "En pan de miga, bien dorado.",
  "precio": 5200,
  "foto": "fotos/tostado.webp",
  "etiqueta": "Nuevo",
  "precio_anterior": 6000,
  "disponible": false
}
```

- `nombre` y `precio` son obligatorios. El precio va **sin** `$` ni puntos: `5200` se muestra `$ 5.200`.
- `descripcion`, `foto`, `etiqueta` y `precio_anterior` son opcionales. Si no ponés foto, se muestra el emoji de la categoría.
- `"disponible": false` lo oculta sin borrarlo (agotado). Para volver a mostrarlo, borrá esa línea o poné `true`.
- `"destacado": true` lo muestra en grande, primero en su categoría (⭐ Recomendado).
- Tamaños con distinto precio: en lugar de `precio`, usá
  `"variantes": [ { "nombre": "Jarrito", "precio": 2500 }, { "nombre": "Taza grande", "precio": 3200 } ]`
- Cuando cambies precios, cambiá también `"actualizado": "AAAA-MM-DD"`, que es la fecha que aparece al pie.

Una oferta (en `"ofertas": [ ... ]`, arriba de las categorías) se escribe así. Todo es opcional menos `titulo` y `precio`;
`dias` usa `lun mar mie jue vie sab dom`; `desde`/`hasta` son horas y `inicio`/`fin` fechas; `"activa": false` la pausa:

```json
{ "titulo": "Desayuno completo", "descripcion": "Café con leche + 2 medialunas", "precio": 6500, "precio_anterior": 7700,
  "foto": "fotos/desayuno.webp", "etiqueta": "Combo", "dias": ["lun", "mar", "mie", "jue", "vie"],
  "desde": "08:00", "hasta": "11:30", "inicio": "2026-11-01", "fin": "2026-11-30" }
```

**Reglas que rompen todo si te olvidás:** cada producto va entre `{ }`, separado del siguiente por una coma,
y no lleva coma después del último. Los textos van entre comillas `" "`.
Si algo queda mal, la carta muestra un aviso con el número de línea a revisar, y `VER-CARTA.bat` también te avisa.
