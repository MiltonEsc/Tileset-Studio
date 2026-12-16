# OpenAI en Docker

Ver [inicio local](../DOCKER.md). Configurar OPENAI_API_KEY únicamente en .env de la raíz y ejecutar docker compose up -d app. Sin clave, el modo procedural y la persistencia funcionan normalmente.

La API local /api/art comprueba la sesión y reserva la cuota en PostgreSQL antes de enviar la solicitud. Se admiten 40 unidades por cuenta y día UTC con un intervalo de 3 segundos. Texto consume 1 y las imágenes 5, 10 o 20 según la calidad. Son unidades internas, no dólares. Las reservas no se devuelven al cancelar. Los costes reales dependen de la cuenta de OpenAI. La generación y la edición de imágenes requieren confirmación en el cliente. El flujo de paleta envía la descripción y la instrucción de catálogo. La edición de imágenes envía también el PNG seleccionado.

El servidor utiliza GPT-4.1 mini con Responses y GPT Image 2 con Images. Se probaron las peticiones con respuestas simuladas y la cuota con PostgreSQL 17 en Docker. No se usó una clave real ni se realizaron llamadas facturables.

## Editar con GPT

En Editar → Editar con GPT, escribe la modificación deseada. Proponer cambios muestra la comparación en el primer fotograma de la escena de prueba. Refinar propuesta usa el borrador visible. Aplicar cambios acepta el conjunto de modificaciones y Descartar lo elimina. Hasta aplicar, la exportación y el guardado utilizan el diseño actual. Solo paleta restringe la petición siguiente a los cinco colores principales.

Cada propuesta o refinamiento consume una unidad de texto. Se envían el identificador de bioma, los cinco colores, los parámetros artísticos, los campos editables y la solicitud actual junto con las últimas tres instrucciones relevantes de hasta 400 caracteres cada una. La petición excluye el nombre del proyecto, la semilla, los píxeles, la cuadrícula y los retoques. El servidor fija el modelo, las instrucciones de revisión, el esquema estricto y store=false.

El historial local conserva hasta diez aplicaciones. Revertir GPT y Rehacer GPT funcionan en el panel, también mediante Ctrl+Z y Ctrl+Mayús+Z o sus equivalentes con Cmd. Cambiar de plantilla, editar manualmente la configuración o recargar termina la cadena. Se guardan los ajustes aplicados. Los textos y el historial quedan fuera del archivo del proyecto.

Disponible para el modo procedural Pixel Art. Los dibujos, las imágenes importadas y SpriteCook usan sus controles propios. Cambiar parámetros artísticos en un diseño sin dirección de arte activa los ajustes 2.1 y puede modificar formas. La opción Solo paleta mantiene los parámetros actuales.

## Generar un nivel desde una descripción

1. En Niveles, pulsa **Crear con IA**. Puedes elegir **Usar ejemplo** o describir la perspectiva, los terrenos, los objetos y su posición.
2. Elige el tamaño del tile en píxeles (8, 16, 32 o 64) y pulsa **Generar y guardar**. Cada solicitud de generación utiliza una unidad de texto.
3. Revisa la vista previa del nivel ya guardado. **Abrir nivel** lo carga para editarlo. También puedes cerrar la ventana y recuperarlo en **Mis escenas con IA**.

> Bosque mágico visto desde arriba, con un lago al este, senderos de tierra, una posada al norte, pinos y cristales azules. Deja libre la entrada al sur.

El modelo recibe la descripción junto con las instrucciones y el esquema del servidor. Define la composición, las paletas, los objetos y el punto de inicio. El motor local construye el pixel art editable. La cuadrícula mide 48 × 24 celdas. Admite vista superior o plataformas, hasta cinco capas de terreno y diez grupos de objetos. Los sprites personalizados usan una matriz de 16 × 16 con cuatro colores y transparencia. El motor puede omitir instancias que no quepan. Conviene probar el recorrido en **Probar**.

Cada generación crea un nivel nuevo. Los tilesets y assets quedan en las bibliotecas del usuario. Las copias de cada objeto comparten un asset. Si falla el guardado, reintenta desde la misma ventana para reutilizar el diseño y el identificador de la operación sin volver a pedir una propuesta a GPT.

## Diagnóstico de generación

Niveles admite hasta 8.000 caracteres y reserva una unidad local. El servidor valida el plano antes de aceptar el resultado. Si falla la petición al proveedor o la validación del plano, intenta devolver la reserva al mismo día UTC. Se mantiene el intervalo entre intentos. La devolución se indica solo si PostgreSQL la confirma. No se revierten cancelaciones ni solicitudes anteriores. La cuota de Studio es independiente de los cargos de OpenAI.

El registro art failure contiene la operación, categoría de error, estado HTTP, identificador de solicitud si existe y resultado de la devolución. No incluye la descripción, la clave ni el cuerpo de la respuesta. Se puede consultar con docker compose logs --tail 100 app.

## Crear niveles con una referencia visual

En Niveles → Crear con IA, pulsa Imagen de referencia y elige un PNG, JPEG o WebP de hasta 12 MB.

- **Composición y estilo**. El navegador vuelve a codificar la imagen como PNG con el lado mayor limitado a 1024 px. Al generar, OpenAI recibe el PNG, la paleta y las instrucciones para interpretar la escena en un plano editable. Puedes dejar el texto vacío o indicar qué modificar.
- **Solo paleta**. El navegador extrae hasta ocho colores. Solo se envían los tonos y tu descripción. Elige este modo si no quieres compartir la imagen.
- **Props originales con IA**. Opción independiente. Después del plano se solicita confirmación para una hoja de 1024 × 1024 de hasta cuatro objetos estáticos, priorizando los de mayor área colocados en el mapa. Esta llamada recibe nombres, proporciones, perspectiva y paletas derivados del plano. El portal y la cascada conservan sus animaciones.

El plano reserva una unidad de Studio. La imagen opcional reserva otras cinco si se acepta. Los cargos externos dependen de la cuenta API y del contenido. Si rechazas la hoja o hay recortes defectuosos, se conserva el arte local correspondiente. Cancelar la generación detiene el flujo. Reintentar el guardado reutiliza el plano y los píxeles ya recibidos.

Se guardan los recursos generados y la paleta en PostgreSQL. La referencia original no se incorpora al proyecto. El motor adapta las posiciones a las celdas disponibles, así que el encuadre y las formas pueden variar.

## Importar imagen fiel

Este modo es la opción inicial al elegir una imagen en Niveles. El modo de visión descrito anteriormente se llama ahora Reinterpretar con IA.

1. Selecciona la referencia y elige celdas de 32 o 64 px antes de marcar recortes. Se admiten hasta 4.194.304 píxeles, 4096 px por lado y 1728 celdas.
2. Para guardar props opcionales, arrastra rectángulos y escribe sus nombres. Admite 16 zonas de hasta 100 celdas cada una, sin solapamientos. Cada zona incluye los píxeles del fondo. Moverla deja un hueco transparente.
3. Activa o desactiva la detección aproximada de plataformas. Revisa la capa Colisiones antes de jugar. La máscara usa bordes horizontales brillantes y puede omitir terreno oscuro o confundir adornos con plataformas.
4. Pulsa Importar y guardar. El servidor local conserva las piezas y los props. No se usa la API de OpenAI. La cuadrícula se completa con transparencia. PNG image recorta el margen sobrante a la dimensión original mientras el mapa conserve sus dimensiones. Los motores de destino reciben celdas enteras.

La fidelidad se refiere a los píxeles decodificados en el navegador. El archivo exportado puede tener otra compresión y metadatos. Los elementos de una ilustración plana no tienen animación ni fondo oculto recuperable.
