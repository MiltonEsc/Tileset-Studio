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
