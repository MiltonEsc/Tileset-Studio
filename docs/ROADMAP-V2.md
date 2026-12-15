# Tileset Studio 2.0 | Plan de implementación para Codex

Repositorio [MiltonEsc/Tileset-Studio](https://github.com/MiltonEsc/Tileset-Studio) · Propuesta de trabajo · Opción E

## Instrucción de arranque

Trabaja sobre el repositorio existente. Lee las instrucciones aplicables, registra la rama y el SHA inicial, revisa los cambios locales y conserva el trabajo del usuario. Ejecuta primero T00 y T01. Continúa por orden de dependencias en entregas pequeñas. Al terminar cada sesión deja en docs/avance-tileset.md el último ticket verificado, decisiones, pruebas, limitaciones y siguiente tarea. Si falta una credencial, usa datos locales para lo que sea posible y registra qué quedó sin verificar. No publiques, fusiones ramas ni modifiques producción o datos remotos sin autorización.

Objetivo de producto. Un creador elige una plantilla, pinta terrenos, controla la variedad visual, prueba el mapa y obtiene un paquete reproducible para su motor. Conservar la edición manual y los proyectos anteriores. Usar arte original y recursos propios o autorizados.

## 1. Resultado visible esperado

| Perfil inicial | Escena de demostración | Comportamiento que se debe comprobar |
|---|---|---|
| Plataformas lateral | Pradera sobre tierra con cavernas y plataformas flotantes | Césped solo sobre superficies expuestas, laterales y techos diferenciados, saltos y colisiones coherentes |
| RPG rural cenital | Granja con caminos, cultivos y estanque | Pintar caminos, conectar orillas y colocar árboles con base de colisión y copa superpuesta |
| RPG retro cenital | Pueblo con rutas, hierba alta y agua | Paleta limitada configurable, esquinas legibles y escalado entero sin desenfoque |
| Pixel art moderno | Bosque nocturno con agua y luces | Comparar vista base y vista iluminada, cambiar hora y apagar efectos sin alterar los píxeles originales |

Los cuatro perfiles comparten editor, historial, serialización y exportadores. Separar perspectiva (lateral o cenital), reglas de juego y acabado visual. El acabado moderno debe poder aplicarse también a un mapa lateral. Empezar con 16 y 32 px si son compatibles con el proyecto actual, conservando las demás medidas existentes.

## 2. Punto de partida para investigar

La revisión inicial fue estática y parcial. Confirmar la situación en la rama de trabajo antes de implementar. Si una función ya existe, ampliar su cobertura o corregir sus límites en vez de duplicarla.

| Zona | Archivos de partida | Conservar |
|---|---|---|
| Conectividad | src/core/autotile.js, src/constants/bitmaskTable.js | blob47, cardinal17, dual grid, modo manual, bordes y actualización parcial |
| Arte | src/core/proceduralGen.js, tileVariants.js, tilesetDefinition.js dentro de src/core | Texturas, animación, cambios manuales y semillas |
| Mapas | src/core/levelGenerator.js, src/hooks/useLevelMap.js | Cuevas, islas, plataformas, habitaciones, parámetros e historial |
| UI | src/App.jsx, src/components/Editor/EditorWorkspace.jsx, src/components/Level/LevelsWorkspace.jsx | PixiJS, galerías, SpriteCook, traducciones y prueba jugable |
| Salida | src/core/exportLevel.js, src/core/exportSheet.js, src/lib/serialize.js | Tiled, Godot, Unity, PNG y JSON |
| Persistencia | src/hooks/useTilesets.js, src/hooks/useLevels.js y AuthGate | Trabajo local, aislamiento por usuario y recuperación |

## 3. Arquitectura propuesta

- Definir perfiles como datos versionados. Un perfil sugiere perspectiva, paleta, tamaño, materiales, reglas y efectos. Guardar una copia de los parámetros efectivos para que editar el catálogo no cambie los proyectos guardados.
- Separar material lógico, índice visual, decoración, colisión y efectos. Mantener los datos originales como fuente de verdad. Regenerar los índices derivados al cargar cuando sea necesario.
- Añadir campos compatibles con el esquema real. Propuesta mínima para la configuración nueva, sin reemplazar el documento existente.

~~~json
{
  "profileId": "rural-topdown",
  "profileVersion": 1,
  "generatorVersion": 1,
  "seed": 4242,
  "perspective": "topdown",
  "style": "rural",
  "materials": [{"id": 1, "key": "grass"}, {"id": 2, "key": "dirt"}],
  "transitions": [{"base": 1, "overlay": 2, "priority": 10}],
  "effects": {"lighting": false}
}
~~~

Reservar 0 para vacío en la capa nueva. Usar identificadores estables independientes del orden de la interfaz. Mantener la cuadrícula binaria antigua con un adaptador. Evaluar Uint16Array para materiales y definir explícitamente su codificación al serializar. No interpretar bytes antiguos como enteros de 16 bits. Validar dimensiones, rangos y referencias antes de reemplazar el mapa abierto.

- Resolver el dibujo en este orden. Leer vecinos, decidir material base y superposiciones, calcular máscaras según el modo, escoger variantes reproducibles, aplicar cambios manuales y componer. Compartir el cálculo entre previsualización y exportación.
- Derivar la aleatoriedad de semilla, versión, capa, material y coordenadas. Separar semillas de terreno y decoración. La misma entrada debe dar los mismos índices independientemente del orden de pintura.
- Mantener el atlas heredado de 8 × 6 intacto. Guardar variantes adicionales en extensiones o atlas independientes con un manifiesto. Conservar los índices que esperan los importadores.

## 4. Trabajo por entregas

### Entrega 1 · Base estable y primera mejora visible

**T00. Línea base y regresiones.** Inspeccionar package.json, archivo de bloqueo y pruebas existentes. Instalar con el gestor detectado y su modo reproducible. Ejecutar los scripts test y build, actualmente node --test y vite build. Levantar la app con dev. Documentar acceso local, errores previos y versiones. Guardar proyectos de prueba sin datos privados para mapas manuales, autotile, animación y objetos. Capturar editor, nivel y exportación antes de cambiar código.

Aceptación. Un tercero puede reproducir los resultados. Los fallos iniciales aparecen separados de cualquier regresión nueva.

**T01. Primer corte funcional.** Añadir un selector de perfil en la creación de proyectos y una plantilla operativa de plataformas con semilla visible, césped, tierra y cuevas. Reutilizar generatePlatforms y el motor existente. Incorporar una escena fija de 48 × 24 celdas con semilla 4242. Ofrecer previsualización y confirmación antes de reemplazar contenido. Mostrar únicamente perfiles funcionales. Mantener el comportamiento anterior como opción predeterminada para proyectos heredados.

Aceptación. Desde un proyecto nuevo se puede generar, pintar, deshacer, guardar, recargar y exportar PNG. Comparar dos generaciones idénticas y una tercera con otra semilla. Entregar capturas antes y después a igual escala.

### Entrega 2 · Calidad artística y validación

**T02. Variantes.** Ampliar tileVariants.js con motivos dibujados por grupos de píxeles, por ejemplo piedras, mechones y grietas. Ofrecer densidad, intensidad, pesos y semilla. Conservar las zonas de unión, la transparencia y los píxeles editados. Empezar por interiores y después añadir bordes y esquinas compatibles. Evitar que los motivos salten entre fotogramas.

**T03. Inspector.** Crear un mapa de prueba con rectas, esquinas interiores y exteriores, huecos, islas, cruces y corredores de una celda. Detectar índices inválidos, piezas faltantes, salidas de paleta y discontinuidades en zonas donde el contrato exige continuidad. Mostrar coordenadas y permitir enfocar el caso. Tratar las diferencias artísticas ambiguas como advertencias.

Aceptación. Comparativa 1× y 4× de la misma escena con variantes apagadas y activadas. Una pieza rota intencionalmente dispara el diagnóstico esperado. Densidad cero recupera el resultado base. Las variantes preservan las franjas protegidas en todos los cuadros.

### Entrega 3 · Pintura multiterreno

**T04. Modelo y migración.** Crear una capa de materiales opcional con adaptador para las capas anteriores. Añadir lectura, escritura, validación, historial y recuperación. Guardar una copia antes de migrar. Si el proyecto contiene una versión desconocida, impedir sobrescribirlo y permitir recuperar el archivo original.

**T05. Transiciones.** Implementar primero césped y tierra. Añadir arena y agua después. Un par de materiales tiene un único responsable de dibujar la unión. En esquinas con tres materiales ordenar por prioridad y desempatar por ID estable. Para pares sin regla usar un límite simple y avisar en el inspector. Respetar los modos de conexión existentes y el comportamiento de los límites del mapa.

**T06. Edición incremental.** Para cada trazo incluir las celdas cambiadas y el radio que requieran sus reglas. Reutilizar patchIndexMap y patchIndexMapFromCells donde corresponda. Un trazo completo equivale a una acción de historial. Integrar borrador, relleno, copia, pegado y selección. Verificar que las capas bloqueadas no cambian.

Aceptación. Pintar una playa con camino, lago e isla. Borrar el centro, deshacer y rehacer. Comparar índices parciales con recálculo completo después de 100 operaciones reproducibles por modo. Probar bordes, esquinas, triple unión y mapas mínimos. Guardar y volver a abrir sin perder materiales.

### Entrega 4 · Cuatro perfiles jugables

**T07. Plataformas.** Completar reglas de techo, fondo y pared. Revisar el modo de prueba lateral, punto de aparición y colisiones con plataformas. Probar una cueva y un salto alcanzable.

**T08. RPG rural.** Incorporar movimiento cenital en el modo de prueba cuando falte. Añadir caminos, parcelas y estanques. Separar la base sólida de los objetos de su zona dibujada por encima del jugador. Verificar que se pueda caminar detrás de un árbol.

**T09. RPG retro.** Crear una paleta original de referencia, pincel de rutas y hierba alta. Previsualizar reducción de colores antes de aplicarla. Verificar que, sin efectos, el atlas exportado respeta la paleta elegida y el canal alfa.

**T10. Pixel art moderno.** Añadir luz ambiente, focos y control horario como efectos opcionales. Aprovechar la animación disponible para el agua. Mantener un modo económico sin iluminación. Indicar qué efectos solo se ven en el editor y cuáles llegan al motor.

Aceptación. Cada perfil cuenta con escena editable, configuración guardada, prueba jugable y exportación. Cambiar el acabado no altera colisiones ni distribución del terreno. Abrir proyectos anteriores sin asignarles efectos nuevos.

### Entrega 5 · Exportación completa y estabilidad

**T11. Paquete de nivel.** Revisar exportLevel.js y sus importadores. Incluir atlas de objetos utilizados, recortes, anclajes, escalas, volteos, orden, animaciones y colisiones admitidas. Ofrecer un ZIP con rutas relativas y manifiesto. Mantener las descargas existentes. Mostrar advertencias de recursos ausentes antes de generar el paquete.

**T12. Validación por destino.** Empezar por Tiled. Continuar con Godot y Unity. Construir un mapa patrón con dos materiales, una animación, un objeto volteado y una colisión. Comprobar que todas las referencias resuelven y que no se pierde la primera ni la última celda. Registrar versión del motor, procedimiento y captura. Si el motor no está instalado, indicar «validación de estructura únicamente».

**T13. Rendimiento y experiencia.** Medir mapas de 64², 256² y 512² en un equipo documentado. Registrar tiempo de generación, latencia de pincel p95, memoria y cuadros por segundo. Objetivo inicial propuesto de p95 inferior a 50 ms en 256². Mover trabajo pesado a un Worker solo si la medición lo justifica. Cancelar resultados obsoletos. Extraer controles de LevelsWorkspace por función. Añadir textos a los idiomas disponibles, navegación por teclado y estados de error.

Aceptación. Comparativa de rendimiento antes y después, pruebas de guardado y recuperación, y matriz de compatibilidad por destino con límites conocidos.

### Entrega 6 · Ampliaciones posteriores

**T14. Mundos.** Combinar elevación, humedad y temperatura con los generadores existentes. Empezar con islas y cuevas. Verificar continuidad entre regiones, accesibilidad entre puntos de interés y regeneración determinista. Separar generación de mundo de decoración.

**T15. Asistente opcional.** Traducir una descripción a parámetros validados de perfiles, materiales y densidades. Mostrar cambios propuestos y coste si corresponde. Permitir cancelar, confirmar y deshacer. Mantener el flujo manual disponible. Usar un proveedor simulado durante el desarrollo, sin claves en el cliente ni envío de proyectos privados.

Estas ampliaciones quedan fuera del primer lanzamiento estable. Abordarlas cuando las cuatro escenas y la exportación estén verificadas.

## 5. Pruebas y cierre de cada ticket

| Prueba | Evidencia exigida |
|---|---|
| Unitarias | Barrer las 256 máscaras de ocho vecinos cuando corresponda, comprobar poda diagonal, índices válidos, límites y modos alternativos |
| Compatibilidad | Comparar proyecto antiguo antes y después de lectura, edición, guardado y reapertura. Incluir hojas manuales y animadas |
| Determinismo | Comparar bytes RGBA e índices lógicos con igual versión y semilla. Evitar depender de metadatos de PNG |
| Visual | Capturas con semilla, escala, tiempo de animación y navegador fijos. Revisar cambios de referencia antes de aceptarlos |
| Interacción | Automatizar con Playwright crear, pintar, deshacer, recargar y exportar. Probar también cancelar una regeneración |
| Exportación | Validar archivos, dimensiones, índices, rutas, objetos y duración de cuadros. Diferenciar verificación estructural y prueba en motor |

Cada entrega debe incluir código, pruebas, capturas cuando cambie la interfaz o el arte, instrucciones de reproducción y una nota de compatibilidad. Mantener separados los cambios de formato, motor y presentación. No sustituir pruebas que fallan por expectativas nuevas sin explicar el motivo.

## 6. Formato de respuesta de Codex

1. Ticket terminado y resultado visible.
2. Archivos modificados y decisiones que afectan a proyectos anteriores.
3. Comandos ejecutados y resultados reales.
4. Cómo probarlo en menos de cinco minutos.
5. Evidencia visual y casos sin verificar.
6. Siguiente ticket y dependencias.

Primera meta de revisión para Milton. Abrir el editor actual y generar con un clic una pradera lateral de semilla 4242. Pintar una plataforma, deshacerla, recuperar la escena y exportar la imagen. El siguiente hito compara sobre ese mismo nivel la calidad visual de las variantes.
