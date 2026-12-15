# OpenAI en Docker

Ver [inicio local](../DOCKER.md). Configurar OPENAI_API_KEY únicamente en .env de la raíz y ejecutar docker compose up -d app. Sin clave, el modo procedural y la persistencia funcionan normalmente.

La API local /api/art comprueba la sesión y reserva la cuota en PostgreSQL antes de enviar la solicitud. Se admiten 40 unidades por cuenta y día UTC con un intervalo de 3 segundos. Texto consume 1 y las imágenes 5, 10 o 20 según la calidad. Son unidades internas, no dólares. Las reservas no se devuelven al cancelar. Los costes reales dependen de la cuenta de OpenAI. La generación y la edición de imágenes requieren confirmación en el cliente. El flujo de paleta envía la descripción y la instrucción de catálogo. La edición de imágenes envía también el PNG seleccionado.

El servidor utiliza GPT-4.1 mini con Responses y GPT Image 2 con Images. Se probaron las peticiones con respuestas simuladas y la cuota con PostgreSQL 17 en Docker. No se usó una clave real ni se realizaron llamadas facturables.
