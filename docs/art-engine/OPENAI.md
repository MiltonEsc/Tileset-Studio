# OpenAI en Tileset Studio

El navegador llama exclusivamente a la función art con la sesión de Supabase. La función comprueba el usuario en Auth y exige una cuenta no anónima. El servidor controla modelo, destino, tamaño, tiempo y cuota. Usa GPT-4.1 mini mediante Responses para texto y GPT Image 2 mediante Images para generación y edición de PNG. [Modelo de texto](https://developers.openai.com/api/docs/models/gpt-4.1-mini) · [Modelo de imagen](https://developers.openai.com/api/docs/models/gpt-image-2) · [Guía de imágenes](https://developers.openai.com/api/docs/guides/image-generation).

## Configuración pendiente por entorno

En una instancia de pruebas de Supabase aplicar supabase/migrations/20261215000100_art_quota.sql, configurar OPENAI_API_KEY como secreto de la función y publicar supabase/functions/art. Supabase aporta SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY al servidor. El cliente solo necesita VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Nunca incluir claves privadas en Vite. Revocar o rotar claves anteriormente distribuidas en builds públicos si las hubo. El código de esta rama no modifica instalaciones ya desplegadas.

## Política inicial configurable

Se reservarán 40 unidades por cuenta y día UTC con 3 segundos mínimos entre solicitudes. Texto cuesta 1 unidad, imagen de calidad baja, media o alta consume 5, 10 o 20. Son unidades internas de control, no estimaciones de facturación en dólares. Se reserva antes de contactar a OpenAI, incluso si falla o se cancela la operación. La edición remite la imagen seleccionada al servidor. La propuesta procedural remite solo el texto y una instrucción fija de catálogo. No se graban prompts ni imágenes en la tabla de cuotas. Para un despliegue público definir además límites de gasto en la cuenta del proveedor.

## Validación local

npm test incluye simulaciones del manejador HTTP, validación de especificaciones y rechazo de sesiones y respuestas inválidas. scripts/quota-test.sql crea roles y usuarios ficticios para una instancia PostgreSQL recién inicializada y desechable. No ejecutarlo en una base compartida. La prueba pasó en PostgreSQL 17. No se desplegó la función ni se invocó una cuenta real. Falta probar el acceso de extremo a extremo con Auth y Edge Runtime y verificar el consumo facturado.
