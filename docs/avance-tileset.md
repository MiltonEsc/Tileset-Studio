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
