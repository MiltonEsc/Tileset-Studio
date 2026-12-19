# Entrega 1
## T00 · Línea base
main limpio en 9c3e6de674eeca2bf47ae441aa354b9528cc98be. Rama feature/tileset-studio-v2. Windows, Node 22.17.0, npm 11.6.2, lock v3, Vite 5.4.21 y Chromium 151.0.7922.34. npm ci --no-audit, npm test (85/85) y npm run build correctos. Sin fallos iniciales en este recorrido.

En el commit T00 ejecutar npm run dev -- --host 127.0.0.1 y en otra terminal node scripts/review.mjs before (instalar Chromium con npx playwright install chromium si falta). Puerto 3000, 1600 × 960, DPR 1, captura estática sin animación, 18 px por celda en nivel. scripts/fixtures.mjs reproduce los JSON de docs/fixtures. El objeto referencia un recurso ficticio sin atlas. Sin .env local, la galería de nube no guarda. Usar Project JSON e Import JSON.

### Auditoría
App coordina el diálogo inicial, editor y carga de capas. useLevelMap conserva cuadrícula binaria, índices manuales desplazados al serializar, objetos e historial. La carga también acepta una sola capa antigua. levelGenerator ya ofrece plataformas con semilla. autotile calcula y parchea índices blob47, cardinal y dual. tilesetDefinition reconstruye y cachea hojas, animaciones y retoques. LevelsWorkspace usa Pixi para editar y Canvas para PNG con variantes opcionales. exportLevel cubre Tiled, Unity y Godot. Los objetos dependen de la galería externa. useLevels guarda en Supabase y App mantiene recuperación local. El JSON de archivo duplica la serialización de guardado. Conviene compartirla al añadir el perfil sin cambiar columnas.

Siguiente tarea T01 sobre el diálogo existente.

## T01 · Verificado
Motor 447f121 e integración 6dc5bb5. El perfil Clásico sigue seleccionado al abrir el diálogo. Plataformas · Pradera genera 48 × 24 con generatePlatforms, terreno ondulado y tres cuevas. La semilla varía las plataformas y el césped. Las bóvedas son fijas. Los retoques RGBA en piezas sin vecino superior usan el mecanismo existente de overrides. Los datos de origen se guardan en layers[0].tileset.profile. No se cambió la tabla de índices ni el esquema SQL. La semilla describe la generación inicial, no las ediciones posteriores. Se corrigió el tinte rojo detectado en la revisión visual usando una capa de terreno normal.

### Reproducción
1. Con npm ci instalado, ejecutar npm run dev -- --host 127.0.0.1 y abrir http://127.0.0.1:3000/.
2. Elegir Plataformas · Pradera, 32 px y 4242. Revisar la vista previa y pulsar Crear pradera. La acción sustituye el trabajo abierto y reinicia el historial. Cancelar conserva el contenido.
3. Pintar en el cielo y deshacer. En Exportar, descargar Project JSON. Recargar, aceptar Clásico, abrir Niveles e importar con Import JSON. Descargar PNG image.
4. Automatizar con node scripts/review.mjs after. Para las referencias originales usar el commit 58e1c3d en un directorio separado. El script bloquea solicitudes externas del navegador.

npm test 90/90 y npm run build correctos. Dos ejecuciones 4242 con índices y RGBA de atlas idénticos y otra con 4243 e índices diferentes para 8, 16, 32 y 64 px. Playwright confirmó pintura, deshacer, cancelación, recarga, igualdad del JSON y coincidencia SHA-256 de los píxeles RGBA de la vista previa y del [PNG de 1536 × 768](visual/meadow.png). También editó y reabrió los cuatro archivos de prueba. Sin errores de página. Sin verificación de Supabase, del dibujo del objeto externo, de temporización animada ni de motores externos.

### Comparación a igual escala
La referencia usa plataformas del generador original con Tierra. Ambas escenas usan 4242 y las mismas dimensiones. Cambian la geometría y el acabado.

| Vista | T00 | T01 |
|---|---|---|
| Proyecto | ![Inicio](visual/before-editor.png) | ![Perfil](visual/after-editor.png) |
| Nivel | ![Plataformas](visual/before-level.png) | ![Pradera](visual/after-level.png) |
| Exportación | ![Menú original](visual/before-export.png) | ![Menú de pradera](visual/after-export.png) |

Siguiente ticket T02. Usar la escena 4242 para reducir la repetición visible de la tierra con variantes interiores, preservando las uniones y retoques. T07 cubrirá techos, paredes y validación de saltos y colisiones.

# Entrega 2 · T02 y T03 verificados

Inicio limpio en feature/tileset-studio-v2, 8c2b4cd. T02 en c5c7392, T03 en 7394c52, compatibilidad en eb5516c. Sin cambios de esquema, producción ni rama principal.

## T02 · Motivos por capa

En Niveles, crear Pradera a 32 px con semilla 4242. Abrir **Motivos e inspector** en el panel derecho. Pulsar **Aplicar motivos**. La configuración inicial usa densidad 64, intensidad 80 y pesos 55/20/25 para piedras, mechones y grietas. Cada aplicación se puede deshacer. Desactivar motivos recupera el comportamiento previo de la capa, incluido el interruptor clásico si estaba encendido.

La configuración opcional versionada viaja en layers[].tileset.variation con una semilla independiente y un valor derivado de capa y bioma. La selección por coordenadas usa el mismo índice visual en Pixi, PNG y exportación de nivel. El atlas derivado se conserva en una caché por referencia y se extiende desde la posición 48. Cada cuadro conserva los mismos índices de motivos. Las piezas con overrides se excluyen completas, incluidas las cubiertas de césped de T01. Los motivos están destinados a Blob47 de 8 a 64 px. Se mantienen las capas manuales y los modos alternativos sin aplicarles motivos.

| Escala | Desactivados | Activados |
|---|---|---|
| 1× · 1536 × 768 | ![Base](visual/off-1x.png) | ![Motivos](visual/on-1x.png) |
| 4× · 8 × 5 celdas desde (16, 13) | ![Detalle base](visual/off-4x.png) | ![Detalle con motivos](visual/on-4x.png) |

El recorte usa vecino más cercano. Se modificaron 42 253 píxeles del mapa completo. Ningún cambio en alfa ni en la franja de cuatro píxeles de cada celda. La imagen desactivada coincide en RGBA con T01. [Controles en el editor](visual/variants-panel.png).

## T03 · Inspector de uniones

Pulsar **Inspeccionar uniones**. El patrón de 32 × 32 incluye los 47 vecindarios válidos, rectas, esquinas, islas, huecos, cruces y pasos de una celda. El análisis recorre las extensiones y sus cuadros, incluso variantes sin uso en el patrón. Compara con la hoja de origen y su paleta de colores generados y declarados. No juzga la continuidad artística del color entre piezas distintas. Una diferencia de silueta genera un aviso. Seleccionar un hallazgo resalta sus coordenadas y amplía el entorno.

| Original | Simular fallo en una copia |
|---|---|
| ![Sin incidencias](visual/variants-inspector.png) | ![Franja alterada](visual/variants-fault.png) |

Pradera dio 0 errores y 0 avisos. La simulación modificó la primera fila de la pieza 47 en memoria y produjo 1 error de franja en (25, 21), cuadro 0, y 5 avisos de silueta. El mapa editable permanece intacto.

## Pruebas y límites

- npm test pasó 100/100. npm run build y git diff --check correctos.
- Con el servidor local de T00, node scripts/review.mjs variants reproduce las capturas en Chromium 151.0.7922.34, comprueba la simulación, la densidad cero, deshacer y reimportar JSON por comparación RGBA.
- node scripts/review.mjs regression pasó edición, cancelación, recarga, PNG y los cuatro proyectos de T00 sin sobrescribir las referencias.
- Pruebas unitarias de transparencia y franjas en cuadros de 8/16/32/64 px, índices, piezas ausentes, paleta, pesos, arte manual y estructura de animación Tiled. No se ejecutaron motores externos, servicios remotos ni mediciones de rendimiento. El inspector trabaja sobre un mapa de prueba Blob47. La paleta de referencia admite los tonos del original, incluidos los retoques existentes.

Último ticket verificado T03. Sigue T04, modelo multiterreno y migración con copia de seguridad, validación de versiones y adaptador para cuadrículas binarias.

# Entrega 3 · T04, T05 y T06 verificados

Inicio limpio en feature/tileset-studio-v2, 6983aae. Sin cambios en main, SQL ni datos de producción.

## T04 · Modelo y recuperación (013e5c7)

La conversión es opcional por capa de autotiling. Guarda primero una instantánea local «Before materials» en el historial de recuperación del usuario (12 entradas). Si la escritura falla, no convierte la capa. La conversión también se puede deshacer. La capa conserva su atlas y los retoques. La pradera original exportada antes y después de migrar dio el mismo PNG.

Las capas antiguas conservan Uint8Array. En capas convertidas, grid es Uint16Array y materialGrid guarda versión 1, codificación u16le y datos base64. El campo gridB64 sigue siendo ocupación binaria. IDs estables de esta versión, 0 vacío, 1 césped, 2 tierra, 3 arena, 4 agua y 5 atlas original. Un lector antiguo solo verá la ocupación. No usarlo para volver a guardar proyectos multiterreno. Se validan tamaños, longitud, versión y referencias antes de sustituir el nivel. Playwright rechazó la versión 999 y recuperó el archivo original byte por byte sin cambios en el proyecto abierto.

## T05 · Uniones y arte (21d6836, e8f2e12)

Cada par del catálogo tiene un responsable de la transición. Para distancias iguales decide la prioridad y después el ID. El inspector de materiales informa de límites simples con el atlas original. Pixi y exportación usan la misma composición de vecindarios. La hoja original conserva sus índices y la exportación añade las combinaciones usadas. Los nuevos materiales son estáticos. El control de motivos de T02 sigue actuando sobre las piezas originales compatibles.

| Primera prueba con texturas de bioma | Ajuste final con reflejos y grano disperso |
|---|---|
| ![Primer render](visual/materials-first.png) | ![Playa final](visual/materials-beach.png) |

Misma geometría de 48 × 24 y 32 px por celda. La primera imagen documenta una iteración interna de T05. El ejemplo de playa tiene geometría fija en función del tamaño del nivel. La semilla visible de Pradera corresponde al proyecto de origen.

## T06 · Pintura incremental (0deabc5)

1. Abrir http://127.0.0.1:3000/ con npm run dev -- --host 127.0.0.1. Crear Pradera a 32 px y semilla 4242.
2. En Materiales, pulsar **Activar materiales y crear copia**. Usar **Playa de prueba** y confirmar **Crear playa** para reemplazar el terreno de la capa activa.
3. Elegir Tierra y prolongar el camino. Borrar con clic derecho, deshacer y rehacer. Con Seleccionar y Área, marcar un rectángulo, usar Ctrl+C y Ctrl+V y hacer clic en el destino.
4. Guardar con Exportar y Project JSON. Reabrir con Import JSON. La copia previa está en Proyectos y recuperación.

| Editor y minimapa | Camino prolongado con el pincel |
|---|---|
| ![Editor](visual/materials-level.png) | ![Edición](visual/materials-path.png) |

### Verificación

- npm test pasó 110/110. npm run build y git diff --check correctos.
- Para Blob47, cardinal17 y dual grid se compararon ambos métodos de actualización parcial con el cálculo completo durante 100 operaciones por modo, borde y tamaño (1 × 1, 1 × 5, 6 × 1, 17 × 13). Total de 2400 pasos. Se comprobaron coordenadas sucias, migración e índices de exportación. Selección, rotación, expansión y bloqueo tienen pruebas unitarias.
- node scripts/review.mjs materials en Chromium 151.0.7922.34 verificó copia previa, migración, aviso de par sin regla, playa, borrador, deshacer, rehacer, trazo largo como una acción, relleno, bloqueo, copiar y pegar 4 × 4, recarga, igualdad de PNG y recuperación de versión desconocida. Capturas a 1600 × 960, DPR 1 y exportaciones de 1536 × 768.
- node scripts/review.mjs regression y node scripts/review.mjs variants pasaron. Se mantuvieron las referencias visuales históricas de T02. Sin pruebas en Supabase, motores externos ni medición formal de latencia. Las interacciones visuales se probaron con Blob47. Los modos alternativos se comprobaron en el núcleo.

Último ticket verificado T06. Sigue T07, reglas laterales de techo, fondo y pared, aparición, colisiones y salto alcanzable en Pradera.

# Entrega 4 · T07 a T10 verificados

Inicio limpio en 07e155e, rama feature/tileset-studio-v2. Sin fusión, publicación ni cambios de base de datos. El modo clásico sigue disponible. Los perfiles nuevos comparten capas, materiales, objetos, historial y formato de proyecto. La primera capa que contiene tileset.profile proporciona los parámetros de juego y acabado. Los recursos integrados se reconstruyen localmente a partir de sus identificadores studio.v1.

## T07 · Plataformas (a7ae48a)

Probar ahora ejecuta movimiento y colisiones con paso fijo de 1/120 s. La pradera 4242 usa aparición (11, 11), con búsqueda de un suelo válido si se edita el entorno. Las cavidades se distinguen del aire exterior por conectividad desde el perímetro. El fondo y las sombras de pared y techo son exclusivos de la prueba. Mover con WASD o flechas, saltar con espacio, C para entrar en la cueva de prueba, R para volver y Esc para salir. C cambia la aparición de prueba y no representa una ruta transitable desde la superficie.

| Editor previo | Prueba lateral | Cueva |
|---|---|---|
| ![Edición](visual/after-level.png) | ![Superficie](visual/profiles-side.png) | ![Cueva](visual/profiles-cave.png) |

[Salto verificado a la plataforma izquierda](visual/profiles-jump.png). Las pruebas comprueban aterrizaje a altura 8, techo y pared de la cueva.

## T08 · Granja (e1d6728)

Movimiento cenital, cultivos, camino, vallas, estanque y objetos editables. Usar Escena para colocar un roble. Solo la base es sólida y la copa puede ocultar al personaje cuando camina detrás. El agua bloquea el paso en vista cenital. La colisión de los objetos integrados usa la base horizontal de la huella, sin recalcular su forma para giros.

| Granja | Prueba tras colocar un roble |
|---|---|
| ![Granja](visual/profiles-farm.png) | ![Copa](visual/profiles-canopy.png) |

[PNG con objetos](visual/profiles-rural.png).

## T09 · Pueblo (230bc86)

Pueblo comienza con celdas de 16 px. Tierra permite trazar rutas y Hierba alta admite un trazo continuo que se deshace como una acción. La paleta admite tres propuestas y edición de tonos. La vista previa se puede cancelar. Aplicar paleta conserva los colores efectivos en el proyecto. El zoom retro usa múltiplos enteros. La cuantización conserva el canal alfa.

| Huerto · 16 tonos | Bolsillo · 8 tonos |
|---|---|
| ![Huerto](visual/profiles-orchard.png) | ![Bolsillo](visual/profiles-retro.png) |

[Previsualización](visual/profiles-preview.png), [prueba jugable](visual/profiles-village.png) y [atlas de Tiled](visual/profiles-atlas.png). Se decodificó el atlas PNG descargado en Chromium con cero píxeles visibles fuera de la paleta y 1536 píxeles transparentes.

## T10 · Bosque (3bcadaf)

Iluminación se puede activar también en Pradera. Los faroles crean focos y la hora cambia la luz ambiente. El agua usa el intervalo de animación existente. Económico suspende la composición y su temporizador. JSON conserva los ajustes. Los efectos de pantalla son exclusivos del editor y la prueba. Las descargas PNG y de motores mantienen el arte base. Los proyectos anteriores no adquieren iluminación automáticamente.

| [Base](visual/profiles-base.png) | 12 h | 22 h |
|---|---|---|
| ![Base](visual/profiles-base.png) | ![Mediodía](visual/profiles-day.png) | ![Noche](visual/profiles-night.png) |

[PNG base](visual/profiles-forest.png) y [bosque en prueba](visual/profiles-forest-play.png). Verificado que apagar la iluminación produce el mismo PNG y no cambia la cuadrícula ni la marca de colisión.

## Reproducción y límites

- npm test pasó 117/117. npm run build y git diff --check correctos.
- Con npm run dev -- --host 127.0.0.1, ejecutar node scripts/review.mjs profiles. Chromium 151.0.7922.34, 1600 × 960, DPR 1, semilla 4242. Granja se probó a 32 px, Pueblo y Bosque a 16 px. Se comprobó reapertura JSON y exportación PNG. La animación de reflejos se verifica por avance de cuadro y puede variar entre capturas.
- Pasaron node scripts/review.mjs regression, node scripts/review.mjs variants y node scripts/review.mjs materials. Se conservaron las referencias históricas de las entregas anteriores.
- Sin pruebas de Supabase ni ejecución dentro de Tiled, Godot o Unity. Las descargas para motores aún no incluyen el atlas independiente de objetos. No se midió rendimiento formal.

Último ticket verificado T10. Siguiente T11, paquete ZIP de nivel con manifiesto, atlas de objetos, animaciones, transformaciones, colisiones y avisos de recursos ausentes.

# Entrega 5 · T11–T13 · 2026-12-15

Rama feature/tileset-studio-v2. Base f52351d. Sin fusión ni acceso a producción.

## T11 · Paquete de nivel

[Descargar patrón ZIP](fixtures/pattern.zip) · [Proyecto editable](fixtures/pattern.json) · [Exportación](visual/package-export.png)

Exportar → Paquete ZIP conserva las descargas individuales. Se reutilizan buildLevelModel, los atlas de materiales y playWorld. El manifiesto v1 incluye rutas relativas, unidades, animación, recortes nativos de los objetos utilizados, anclaje central, escala, orden, giros y volteos. Las colisiones sólidas se agrupan por filas. La iluminación y los reflejos siguen en el editor. Los recursos ausentes bloquean el ZIP y se muestran en el menú. Se extrajo ExportMenu, con Escape, errores y textos nuevos en español e inglés.

## T12 · Compatibilidad

Patrón rural 48 × 24 a 16 px, semilla 4242, césped, tierra, agua y terreno original animado de tres cuadros a 260 ms. [Editor](visual/package-pattern.png) · [Render real en Godot](visual/godot.png)

| Destino | Verificación | Límites y uso |
|---|---|---|
| Tiled | validación de estructura únicamente | Editor ausente. Abrir level.tmj junto a los PNG. Se verificaron dimensiones, identificadores, extremos, animaciones, recortes y bandera horizontal. Colisiones en grupo oculto. |
| Godot 4.7.2 stable ed1daf0bf | Importador ejecutado, 1.152 celdas leídas, cambio de cuadro, 98 sprites y 28 tramos de colisión. Captura OpenGL 3.3 Compatibility. | Extraer en res:// y ejecutar level_importer.gd en una escena abierta. La prueba invoca build directamente. No se verificó guardar la escena desde la interfaz del motor. |
| Unity | validación de estructura únicamente | Sin Editor disponible. JSON, índices de atlas y referencias de imágenes comprobados. C# sin compilar. Asignar level.json, texturas en orden de id y objects.png sin redimensionar, filtro Point. Ejecutar Build Level. |

Con Vite local en 127.0.0.1 puerto 3000, ejecutar node scripts/review.mjs package. El script verifica la descarga y prepara node_modules/level-check. Usar godot --headless --path node_modules/level-check --import y godot --headless --path node_modules/level-check --quit-after 20 --script res://verify.gd. Comprobar PASS sin errores. Para la captura copiar scripts/capture.gd al proyecto temporal y ejecutar godot --path node_modules/level-check --rendering-method gl_compatibility --resolution 768x384 --script res://capture.gd. El resultado es capture.png.

## T13 · Rendimiento y experiencia

[Comparativa nativa y métricas](visual/bench.png) · [Antes](bench-prod-before.json) · [Después](bench-prod-after.json)

| Mapa | Generación ms | Pincel p95 ms | FPS efectivos | Heap JS MiB |
|---|---:|---:|---:|---:|
| 64² | 0,9 → 0,9 | 34,7 → 34,2 | 60,4 → 60,3 | 26,1 → 15,9 |
| 256² | 8,4 → 8,5 | 71,4 → 34,2 | 35,7 → 60,1 | 114,5 → 45,1 |
| 512² | 35,3 → 32,3 | 202,3 → 34,3 | 11,2 → 59,9 | 274,3 → 48,6 |

Windows, i7-10700F, 16 hilos, 23,9 GiB, GeForce 210, Node 22.17.0, Vite 5.4.21, Playwright Chromium 151.0.7922.34 headless a 1600 × 960. Compilaciones locales de producción. Una serie por tamaño, cuevas 4242, mediana de nueve generaciones, terreno binario estático de 8 px mostrado a 4 px, 20 trazos y 20 borrados sintéticos. Latencia hasta dos requestAnimationFrame, aproximación con suelo de unos 33 ms a 60 Hz. FPS calculados con 80 callbacks. Memoria JS puntual, excluye GPU. Las medidas de desarrollo en bench-before.json y bench-dev-intermediate.json son diagnósticas, la segunda es parcial. El perfil mostró coste elevado de inspección de matrices por React en desarrollo.

Se comparten el cálculo incremental de autotiling y los índices visuales. Desde 4096 celdas se usa Canvas 2D para pintar terreno estático, sin objetos, animaciones, suavizado ni máscaras de colisión y hasta 8192 px por lado de raster. El resto sigue en PixiJS y queda fuera de las cifras. El minimapa agrupa el dibujo en una imagen. El lote de seis variaciones pasa a Worker desde 65536 celdas por el coste agregado de las seis generaciones. Cambiar parámetros o cancelar descarta el trabajo. Los encabezados admiten teclado.

Se compiló f52351d en node_modules/pre-v2 con git archive de index.html, src, public, package.json y vite.config.js y el mismo Vite. Tras npm run build, ejecutar node scripts/bench.mjs before node_modules/pre-v2 y node scripts/bench.mjs after . Luego node scripts/raster.mjs node_modules/pre-v2 y node scripts/compare.mjs. En la captura de 64² sin marco ni superposición a 1× coinciden los 262.144 píxeles. Con reducción a 4 px hay diferencias de muestreo entre [PixiJS](visual/terrain-before.png) y [Canvas 2D](visual/terrain-after.png).

npm test 120/120 y build correctos. Playwright pasó package, regression, materials y raster. Se probaron guardado y recarga JSON, proyectos manuales, animados, objetos y autotiling, deshacer, copia de seguridad, recuperación de versión desconocida, cancelación del Worker y seis vistas previas. Sin pruebas de nube.

Último ticket verificado T13 con los límites anteriores. Sigue T14, generación determinista de mundos.

## Revisión artística · 2026-12-15

T14 en pausa. La rama feature/art-engine-v2 parte de 9661c9a. Se realizó limpieza acotada, auditoría y una prueba de concepto separada de césped, tierra y piedra. [Avance y pruebas](art-engine/PROGRESS.md) · [Comparativa](art-engine/VISUAL-REPORT.md). El editor estable sigue cargando el motor anterior.

## Motor artístico activo y OpenAI · 2026-12-15

En feature/art-engine-v2 se sustituyó el motor procedural, se rediseñaron los 23 ejemplos y se integró Crear con GPT, plantillas e importación. [Resultados](art-engine/PROGRESS.md) · [OpenAI](art-engine/OPENAI.md). Las pruebas se hicieron localmente. La función y su migración quedan sin desplegar.

## PostgreSQL 17 y Docker Compose · 15 de diciembre de 2026

La [instalación local]( DOCKER.md ) reemplaza Supabase y sus funciones. El servidor Node sirve la web en 127.0.0.1:3080 y centraliza las cuentas, documentos y OpenAI. Se archivó el esquema anterior sin acceder a datos remotos. La aplicación utiliza un volumen nuevo.

Pasaron 130 pruebas unitarias y node scripts/check-docker.mjs --restart. Playwright verificó alta, guardado, recarga, aislamiento, cuotas, recuperación, cierre de sesión y persistencia del nivel y la sesión al reiniciar ambos servicios. Sin solicitudes facturables. Falta la clave privada para usar OpenAI en vivo.

## Crear con GPT · JSON de paletas

Se solicita un esquema estricto para paletas y se admiten respuestas JSON dentro de un único bloque Markdown. Pruebas 132/132. node scripts/check-palette.mjs verificó el error recuperable y la vista previa de bosque magico en Docker con respuestas simuladas.

## Entregas 01 y 02 · Dirección artística y motor 2.1

GPT propone la paleta y los parámetros del renderizado local. El panel Dirección de arte 2.1 permite editar la luz, el contraste, el límite de colores, los detalles y la variación, con opciones de vegetación, raíces y roca según el material. El editor admite propuestas anteriores y mantiene las definiciones antiguas sin cambios automáticos.

Validación local en feature/art-engine-v2. Pasaron 138 de 138 pruebas y la compilación. Playwright verificó el reintento tras JSON inválido, la vista previa, la aplicación, la modificación y el contenido enviado al guardar con API simulada. Por separado se verificaron registro, persistencia y aislamiento con PostgreSQL en Docker. La regresión cubrió pintura, deshacer, recarga, PNG, animaciones, objetos, edición manual y autotiling. Sin llamadas facturables a OpenAI ni cambios en producción.

[Comparativas a 16, 32 y 64 px y limitaciones](art-engine/VISUAL-REPORT.md).

## Fase 3 · Materiales y variación espacial

Se incorporó Piedra en Niveles → Materiales. Los cinco pinceles de terreno tienen transiciones dentro de una misma capa. Original conserva el atlas asignado y los contactos entre capas siguen separados. Cambia el aspecto de los terrenos pintados y la distribución de variantes procedurales. Se mantienen la ocupación y las ediciones manuales. Para abrir una cuadrícula con Piedra hace falta un lector compatible con materialGrid versión 2.

Pasaron 147 pruebas, la compilación y las comprobaciones de Docker local. Playwright verificó migración con copia, pintura y borrado, historial, bloqueos, selección, guardado y recarga con el mismo PNG. También se validaron las referencias de Tiled y la animación del ZIP. Comandos de revisión con Vite en el puerto 3000, `node scripts/review.mjs materials`, `node scripts/review.mjs regression` y `node scripts/review.mjs package --stone`.

[Comparativas de materiales y plataformas a 16, 32 y 64 px](art-engine/VISUAL-REPORT.md).

## Fase 4 · Relieve, iluminación y simplificación

Se mejoraron las siluetas del bosque, los depósitos de tierra, los reflejos de roca, las sombras de contacto y la orilla. El sombreado queda incorporado en las piezas. No se modificó el formato de los proyectos. Se retiraron dos vistas sin uso y se compartió el código de comparación de escenas.

Pasaron 160 pruebas y la compilación. Playwright verificó materiales, historial, recarga, PNG, animación, objetos, autotiling, paquete ZIP con piedra y la propuesta GPT simulada. Docker local verificó sesiones, permisos y persistencia en PostgreSQL. [Comparativas de materiales y plataformas](art-engine/VISUAL-REPORT.md).

La siguiente entrega de la hoja de ruta simplifica Crear, Editar, Probar y Exportar.

## Fase 5 · Flujo de trabajo del editor

Crear, Editar, Probar y Exportar comparten el tileset y mantienen el estado al navegar. El atlas se ajusta al área central. Probar incluye tres escenas, pintura, borrado, cuadrícula y deshacer por trazo. Las escenas se conservan durante la sesión del editor y se pierden al recargar. Exportar ofrece PNG de 16 o 48 piezas a 1×, 2× o 4× y ZIP de la escena de prueba con mapas e importadores para Tiled, Godot y Unity. El nivel del proyecto se exporta desde Niveles.

Pasaron 160 pruebas y la compilación. Playwright validó el recorrido de la fase 5, propuestas GPT simuladas, regresión del editor de niveles y exportación del paquete con piedra. Se verificaron guardado, recarga y aislamiento en Docker con PostgreSQL local. [Comparativas y capturas](art-engine/VISUAL-REPORT.md).

## Fase 6 · Edición conversacional reversible

Se agregó Editar → Editar con GPT para tilesets procedurales Pixel Art. Se pueden refinar propuestas sobre la misma escena, limitar una petición a la paleta, aplicar, descartar, revertir y rehacer. El proyecto conserva solo los ajustes aceptados. La sesión de edición admite diez aplicaciones reversibles. La comparación muestra el primer fotograma.

Pasaron 165 pruebas y la compilación. Playwright verificó las fases 5 y 6, la creación con GPT, la regresión de niveles y el guardado en Docker local. Las respuestas de OpenAI se simularon sin consumir créditos. [Guía](art-engine/OPENAI.md) · [Comparativa visual](art-engine/phase6-pixels.png).

## Niveles completos con IA

Niveles → Crear con IA genera un nivel nuevo de 48 × 24 celdas. Guarda en PostgreSQL las capas con sus tilesets, los assets y las instancias de props en una sola transacción. El nivel abierto se conserva hasta elegir Abrir nivel.

Pasaron 171 pruebas, la compilación y las verificaciones Playwright de escenas, regresión, exportación, edición conversacional y Docker local. Con una respuesta simulada de GPT se guardaron 4 tilesets, 7 assets y 83 instancias en un nivel. Se verificó la recuperación tras perder la respuesta del guardado, sin duplicados. Queda pendiente probar la calidad de propuestas del proveedor real.

[Guía](art-engine/OPENAI.md) · [Antes](art-engine/scene-before.png) · [Después](art-engine/scene-editor.png) · [Mapa completo](art-engine/scene-map.png)

## Ajuste de escenas laterales

Se corrigió la colocación de props en plataformas, la apertura de lagos de tipo ocean bajo una capa de césped y el fondo para niveles laterales nuevos. Las escenas anteriores conservan sus datos. El agua permite atravesar la superficie en Probar y se conserva el fondo sólido donde existe. No hay física de natación. El ZIP incluye background.png y Tiled lo carga como primera capa.

Pasaron 174 pruebas, compilación Docker y Playwright con respuestas simuladas de GPT en vista lateral y superior. En la escena lateral de control, 44 de 46 objetos encontraron espacio frente a los 8 anteriores. Se verificó la ruta alta con cinco saltos mediante advance. [Antes](art-engine/platform-before-map.png) · [Después](art-engine/platform-map.png) · [Probar](art-engine/platform-play.png).

## Props de bosque en niveles con IA

Se añadieron diseños de pixel art para hongos, cristales, flores, arbustos y troncos. El modelo puede elegir su diseño y acento. Se comprueban la cobertura y los tonos de los sprites personalizados. Si el patrón es defectuoso y se reconoce el nombre, se usa el diseño local. Un patrón desconocido sin contraste o casi opaco puede invalidar la propuesta.

## Bosque de plataformas y generación directa

Retiramos el diálogo de reparación. Los diseños de bosque reconocidos se resuelven antes de guardar, también cuando GPT intenta dibujarlos mediante una matriz. Se conservaron los niveles anteriores. La nueva dirección artística se aplica a niveles laterales de bosque nuevos. Las capas usan variantes Blob-47 con césped, tierra, agua y arcilla.

Niveles → Crear con IA → Crear bosque de plataformas (gratis) guarda un ejemplo editable de 48 × 24 con 5 tilesets, 6 assets y 20 props sin usar créditos. La generación por texto utiliza el mismo motor con la composición de GPT.

Pasaron 178 pruebas, compilación de Docker y Playwright con PostgreSQL local. Se verificaron los props, el ejemplo sin solicitudes al proveedor, las dos perspectivas con respuestas simuladas, guardado, recarga y ZIP. La física confirma la ruta superior del ejemplo a 8, 16, 32 y 64 px. [Vista completa](art-engine/forest-map.png) · [Editor](art-engine/forest-editor.png) · [Probar](art-engine/forest-play.png).

## Diagnóstico del 502 en Niveles

Se diferenciaron los fallos de cuota local, acceso, proveedor, conexión, tiempo de espera, rechazo, plano inválido y límite de salida. La descripción admite 8.000 caracteres. La salida del plano tiene un máximo de 12.000 tokens. Los fallos detectados por el servidor tras reservar intentan devolver las unidades locales, salvo cancelación.

180 pruebas superadas. Playwright verificó el mensaje y una descripción larga con node scripts/check-art-errors.mjs. Se comprobó en Docker local la devolución de una reserva en una transacción temporal con rollback. Sin solicitudes facturables. El registro anterior no permite identificar la causa exacta del incidente.

## Bosque bioluminiscente

El generador reconoce un bosque lateral fluorescente en la descripción o el campo sky del plan. La dirección moonforest aplica una paleta de tierra violeta y césped turquesa, dibuja un fondo lunar por planos y amplía el lienzo a 48 × 27. Los diseños incluyen portal, árboles y cascada. La colocación busca ubicaciones próximas si la zona pedida está ocupada. El portal prefiere una superficie que sostenga toda su base. La iluminación del fondo, el portal y la cascada son estáticos.

Se reconstruyeron las terrazas y las pozas de la escena de prueba con semilla 9724. El nuevo ejemplo tiene 3 tilesets y 29 instancias de 10 assets. Pasaron 183 pruebas. Playwright comprobó la recarga, el reintento sin duplicados y la exportación con PostgreSQL local. Las pruebas usan un plano reconstruido sin llamar al proveedor. [Mapa](art-engine/moon-map.png) · [Editor](art-engine/moon-editor.png) · [Prueba](art-engine/moon-play.png).

## Fondo persistente y movimiento

Niveles → Escena permite descargar Fondo PNG, elegir un fondo de otro nivel lateral guardado y pausar o reanudar la animación. Los fondos nuevos se conservan como PNG de 12 píxeles por celda dentro del perfil de nivel en PostgreSQL. La descarga y el ZIP los escalan sin suavizado al tamaño del mapa. Si no hay imagen, sigue disponible el generador por semilla.

En escenas laterales con IA, el portal y la cascada comparten secuencias de 24 fotogramas a 80 ms. El santuario añade halos pulsantes y partículas en la vista previa, el editor y Probar. El ZIP contiene background.png, portal.png y cascade.png cuando corresponda, con tiempos y referencias en manifest.json y level.json. Las hojas de animación requieren configuración en el motor de destino. Los efectos luminosos y partículas pertenecen a Studio.

186 pruebas superadas. Playwright comprobó movimiento, pausa, deshacer, descarga del fondo, ZIP, guardado y recarga local con node scripts/check-scenes.mjs --moon. [Animación](art-engine/moon-animation.png) · [Fondo](art-engine/moon-background.png) · [Editor](art-engine/moon-editor.png).

## Fases 07 y 08 · Arte de objetos y referencia visual

En Niveles → Crear con IA, Props originales con IA solicita una hoja opcional para hasta cuatro tipos de objetos. El editor recorta las piezas, adapta su escala y conserva la base de apoyo. Los recortes que no superan los controles se sustituyen por el dibujo local antes de guardar. Los objetos animados con fotogramas propios quedan fuera de la hoja. Pinos, rocas y vegetación lateral también varían de forma determinista según la semilla.

Imagen de referencia admite PNG, JPEG y WebP de hasta 12 MB. Composición y estilo usa visión y permite dejar vacío el texto. Solo paleta requiere una descripción y extrae hasta ocho colores sin enviar los píxeles. El motor armoniza el fondo, el terreno y los objetos estáticos con los tonos de referencia. El mapa conserva capas editables y el formato de proyectos anteriores. [Guía](art-engine/OPENAI.md) · [Comparativa](art-engine/VISUAL-REPORT.md).

192 pruebas superadas y compilación de producción correcta. Playwright verificó ambos modos, una celda vacía en la hoja de prueba, guardado y recarga PostgreSQL, regresiones de vista superior y lateral, exportación y manejo de errores. Se simuló OpenAI. Queda pendiente medir la calidad de las composiciones y la separación de hojas con respuestas reales.

## Importación fiel de referencias

Niveles → Crear con IA → Imagen de referencia ofrece Importar imagen fiel de forma predeterminada. Divide el PNG, JPEG o WebP decodificado en tilesets manuales de hasta 48 piezas. El nivel almacena los píxeles en PostgreSQL local sin llamar a OpenAI. Se pueden separar rectángulos como props y generar una máscara de colisión lateral aproximada. Se mantiene Reinterpretar con IA como opción creativa independiente.

195 pruebas superadas. En Playwright se guardó, recargó y exportó un PNG de 1672 × 941 con nueve tilesets y cuatro recortes. El resultado tuvo 0 píxeles RGBA diferentes de 1.573.352 en Chromium. También se comprobó la escena del repositorio con 0 diferencias sobre 1.327.104 píxeles. La imagen del usuario quedó fuera del repositorio. [Ejemplo reproducible](art-engine/exact-editor.png).

## Siluetas y reconstrucción local del fondo

Importar imagen fiel permite marcar cada objeto a nivel de píxel. El motor detecta automáticamente el contorno dominante dentro de la zona y estima el fondo oculto por difusión multiescala. El contraste es ajustable por zona. Las vistas Solo objetos y Fondo reconstruido permiten comprobar la separación antes de guardar. Se conserva la importación rectangular opcional y el formato anterior. No hay llamadas a OpenAI.

La selección inicial es manual. Los detalles conectados pueden quedar unidos y los fondos amplios pierden textura. La igualdad de píxeles corresponde a la composición original, no a los detalles ocultos inferidos.

198 pruebas y compilación correctas. Playwright con PostgreSQL local verificó el guardado, la reapertura y la exportación de dos escenas opacas con 0 diferencias RGBA sobre 1.327.104 y 1.573.352 píxeles. Se comprobó la opacidad del fondo y se simuló un desplazamiento de los objetos de 64 px a la derecha y 32 px hacia arriba en un lienzo de prueba. Reproducible con node scripts/check-exact.mjs en Docker local.

[Original](art-engine/moon-map.png) · [Silueta](art-engine/seg-objects.png) · [Fondo](art-engine/seg-background.png) · [Desplazamiento](art-engine/seg-moved.png) · [Editor](art-engine/seg-editor.png)

## Reconstrucción automática por capas con OpenAI

En Niveles → Crear con IA → Imagen de referencia, la opción inicial Reconstruir por capas con IA solicita una detección estructurada y una edición del fondo. El botón indica 6 unidades de cuota, una por análisis y cinco por edición. La imagen se envía reducida. Importar imagen fiel sigue disponible sin coste. Usar como base abre una copia sin ID, con los mismos recursos, que se puede guardar como otro nivel.

Se admiten hasta 64 detecciones de objetos, 32 polígonos y 64 partículas. La lógica de plataformas busca bordes horizontales y componentes conectados a resolución original para corregir coordenadas imprecisas en escenas laterales con superficies brillantes. Los píxeles visibles de la referencia se distribuyen entre las hojas de fondo, suelo, agua, plataformas y props. Bajo las máscaras se integra un fondo generado con corrección local de color y difusión para elementos aislados del cielo. Las partículas se pueden pausar desde Escena.

Prueba real de la gruta con una solicitud de análisis y una de edición. OpenAI devolvió 16 cajas y un contorno de suelo insuficiente. La detección local recuperó cuatro plataformas flotantes y dos estanques. Se guardó un nivel nuevo con 18 assets, 14 tilesets, 11 partículas y una capa de colisión en PostgreSQL local. Se reutilizaron las respuestas reales para verificar el flujo con Playwright sin repetir el gasto. No se incluyen datos del usuario en Git.

202 pruebas superadas y compilación correcta. Chromium verificó la copia, la pausa de partículas, la reapertura y la exportación. Tanto en modo automático como manual hubo 0 píxeles RGBA distintos sobre 1.573.352 en la gruta y sobre 1.327.104 en la muestra del repositorio. El PNG corresponde al arte estático. Se puede reproducir la prueba sin cargos con node scripts/check-exact.mjs --auto en Docker local, usando respuestas simuladas de la muestra.

La separación es aproximada. Pueden quedar objetos unidos, halos o restos de decorado, nombres imprecisos y colisiones que necesiten ajuste. La fidelidad de la composición no mide el detalle oculto reconstruido. [Resultado de prueba](art-engine/auto-result.png) · [Editor](art-engine/auto-editor.png) · [PNG](art-engine/auto-export.png)

## Retirada de Base Gen y del panel Dirección de arte 2.1 · 2026-12-17

Se eliminaron la pestaña Base Gen (generador SpriteCook integrado y su copia en public/vendor), el acabado SpriteCook del modo procedural y el panel Dirección de arte 2.1. Los parámetros artísticos siguen en las definiciones y los propone GPT; ya no se editan a mano.

## Tilesets de material continuo (plataforma, versión 2) · 2026-12-19

La IA pinta solo material: una hoja de 2 × 2 celdas (capa superior, cuerpo, borde colgante, segunda disposición del cuerpo). Cada celda son 64 × 64 píxeles de arte, es decir, 2 × 2 tiles. El montaje es local (src/core/materialTiles.js y src/core/quilt.js):

- Cada celda del mapa muestra el trozo del parche que le toca por su posición, y el dibujo cruza de un tile a otro. El bloque de 2 × 2 tiene hasta tres versiones con el mismo contorno, y por eso también varían los bordes y las esquinas. El tile interior suma otro dibujo alternativo.
- Las costuras se reparan con un corte de mínimo error. Solo se copian píxeles, no se mezclan colores.
- Silueta, contorno, luz (arriba a la izquierda) y esquinas salen de la distancia al aire en coordenadas del mundo, por lo que también son continuos.
- Los 48 tiles base son una versión de un solo tile que repite por sí sola. La exportación PNG 4 × 48 y el ZIP de escena usan las cuatro posiciones.

Los tilesets guardados antes (sin `version: 2`) se siguen dibujando como antes. Para revisar hojas guardadas sin llamar a la API: `node scripts/render-sheets.mjs <salida> 32 docs/tileset-ai/hoja-ia-*.png` (con `PW_CHANNEL=msedge` si falta el navegador de Playwright).

## Bloques geométricos

En Crear → Bloques geométricos hay cinco diseños de partida. Se ajustan la figura, el marco, el relieve, las esquinas, la textura y la unión. Se dibujan por código, sin IA ni unidades, y se guardan y exportan como cualquier tileset procedural.

## Ficha de estilo

La imagen de referencia se analiza una vez (1 unidad) y da una ficha editable: píxeles por tile, contorno, esquinas, colores, sombreado, formas, capa superior y notas. El texto decide el material y la ficha decide cómo se dibuja. Las fichas se guardan con nombre en el navegador. Ejemplo: `docs/tileset-ai/estilo-castillo.png`.

## Estilo cartoon garantizado por código

La ficha ya no es solo una petición a GPT: el compositor aplana los colores, quita motas y dibuja la capa superior en tres tonos planos (`cartoon.js`). En Editar → Estilo de dibujo se cambia el estilo de un tileset guardado al momento y sin gastar unidades.

## Capa de fondo

Los mismos tiles detrás del terreno, sin colisión, con profundidad, tinte y opacidad. En Probar: «Ver con fondo». En Niveles: «Fondo con este tileset», que crea una capa con relieve inicial que se puede pintar y borrar. Se guarda con el nivel y se exporta con su propio atlas.
