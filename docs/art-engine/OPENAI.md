# OpenAI en Docker

Ver [inicio local](../DOCKER.md). Configurar OPENAI_API_KEY únicamente en .env de la raíz y ejecutar docker compose up -d app. Sin clave, el modo procedural y la persistencia funcionan normalmente.

La API local /api/art comprueba la sesión y reserva la cuota en PostgreSQL antes de enviar la solicitud. Se admiten 40 unidades por cuenta y día UTC con un intervalo de 3 segundos. Texto consume 1 y las imágenes 5, 10 o 20 según la calidad. Son unidades internas, no dólares. Las reservas no se devuelven al cancelar. Los costes reales dependen de la cuenta de OpenAI. La generación y la edición de imágenes requieren confirmación en el cliente. El flujo de paleta envía la descripción y la instrucción de catálogo. La edición de imágenes envía también el PNG seleccionado.

El servidor utiliza GPT-4.1 mini con Responses y GPT Image 2 con Images. Se probaron las peticiones con respuestas simuladas y la cuota con PostgreSQL 17 en Docker. No se usó una clave real ni se realizaron llamadas facturables.

## Editar con GPT

En Editar → Editar con GPT, escribe la modificación deseada. Proponer cambios muestra la comparación en el primer fotograma de la escena de prueba. Refinar propuesta usa el borrador visible. Aplicar cambios acepta el conjunto de modificaciones y Descartar lo elimina. Hasta aplicar, la exportación y el guardado utilizan el diseño actual. Solo paleta restringe la petición siguiente a los cinco colores principales.

Cada propuesta o refinamiento consume una unidad de texto. Se envían el identificador de bioma, los cinco colores, los parámetros artísticos, los campos editables y la solicitud actual junto con las últimas tres instrucciones relevantes de hasta 400 caracteres cada una. La petición excluye el nombre del proyecto, la semilla, los píxeles, la cuadrícula y los retoques. El servidor fija el modelo, las instrucciones de revisión, el esquema estricto y store=false.

El historial local conserva hasta diez aplicaciones. Revertir GPT y Rehacer GPT funcionan en el panel, también mediante Ctrl+Z y Ctrl+Mayús+Z o sus equivalentes con Cmd. Cambiar de plantilla, editar manualmente la configuración o recargar termina la cadena. Se guardan los ajustes aplicados. Los textos y el historial quedan fuera del archivo del proyecto.

Disponible para el modo procedural Pixel Art. Los dibujos, las imágenes importadas y SpriteCook usan sus controles propios. Cambiar parámetros artísticos en un diseño sin dirección de arte activa los ajustes 2.1 y puede modificar formas. La opción Solo paleta mantiene los parámetros actuales.
