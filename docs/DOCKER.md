# Tileset Studio local

Con Docker Desktop activo y Node instalado, ejecutar desde la raíz:

```powershell
npm run studio
```

Abrir http://127.0.0.1:3080 y crear una cuenta local. La primera ejecución genera las contraseñas de PostgreSQL en .env, construye la aplicación y crea el volumen studio-data. Conservar .env fuera de Git y respaldarlo junto con la base. No regenerar las contraseñas con un volumen existente. El script de inicialización de PostgreSQL solo se ejecuta al crear la base.

La aplicación Docker sirve la web compilada y la API en el mismo origen. Solo escucha en la interfaz local. PostgreSQL 17 queda en la red de Compose, sin puerto expuesto. La API utiliza el rol studio_api. Los datos de cada usuario se filtran por la sesión de siete días. El acceso a Docker equivale al acceso administrativo. Este despliegue está destinado a equipos locales de confianza.

- Para activar OpenAI, completar OPENAI_API_KEY en .env y ejecutar `docker compose up -d app`. No usar variables VITE para secretos.
- Para detener y volver a iniciar, usar `docker compose stop` y `docker compose start`. Evitar `down -v`, que elimina datos.
- Para recuperar la contraseña de una cuenta local, ejecutar `docker compose exec app node server/main.js recover correo@ejemplo.com` con el correo de la cuenta. Abrir el enlace privado en el mismo equipo. Caduca en 15 minutos y revoca las sesiones anteriores al cambiar la contraseña.
- Para respaldar la base, ejecutar `docker compose exec db pg_dump -U postgres -d studio -Fc -f /tmp/studio.dump` y `docker compose cp db:/tmp/studio.dump ./studio.dump`. Mantener el archivo fuera del repositorio y protegerlo como datos privados.
- Para probar la instalación local ejecutar `node scripts/check-docker.mjs`. Crea y elimina dos cuentas con identificadores aleatorios. No realiza solicitudes facturables.
- El puerto 3000 de `npm run dev` sigue disponible para desarrollo sin API. No comparte sesiones ni almacenamiento del navegador con el puerto 3080.

El volumen empieza vacío. No se copian datos remotos automáticamente. Los niveles JSON se pueden abrir con Import JSON. Las migraciones históricas en docs/archive-supabase no forman parte del arranque.
