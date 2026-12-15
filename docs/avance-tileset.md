# Entrega 1
## T00 · Línea base
main limpio en 9c3e6de674eeca2bf47ae441aa354b9528cc98be. Rama feature/tileset-studio-v2. Windows, Node 22.17.0, npm 11.6.2, lock v3, Vite 5.4.21 y Chromium 151.0.7922.34. npm ci --no-audit, npm test (85/85) y npm run build correctos. Sin fallos iniciales en este recorrido.

En el commit T00 ejecutar npm run dev -- --host 127.0.0.1 y en otra terminal node scripts/review.mjs before (instalar Chromium con npx playwright install chromium si falta). Puerto 3000, 1600 × 960, DPR 1, captura estática sin animación, 18 px por celda en nivel. scripts/fixtures.mjs reproduce los JSON de docs/fixtures. El objeto referencia un recurso ficticio sin atlas. Sin .env local, la galería de nube no guarda. Usar Project JSON e Import JSON.

### Auditoría
App coordina el diálogo inicial, editor y carga de capas. useLevelMap conserva cuadrícula binaria, índices manuales desplazados al serializar, objetos e historial. La carga también acepta una sola capa antigua. levelGenerator ya ofrece plataformas con semilla. autotile calcula y parchea índices blob47, cardinal y dual. tilesetDefinition reconstruye y cachea hojas, animaciones y retoques. LevelsWorkspace usa Pixi para editar y Canvas para PNG con variantes opcionales. exportLevel cubre Tiled, Unity y Godot. Los objetos dependen de la galería externa. useLevels guarda en Supabase y App mantiene recuperación local. El JSON de archivo duplica la serialización de guardado. Conviene compartirla al añadir el perfil sin cambiar columnas.

Siguiente tarea T01 sobre el diálogo existente.
