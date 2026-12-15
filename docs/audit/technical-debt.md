# Deuda técnica

1. aiTile.js mezcla procesado local con rutas para OpenAI, Gemini, fal, Cloudflare y Recraft. aiAsset y aiText y las vistas de Editor, Assets y SpriteCook requieren una migración coordinada. Los proxies Vite no constituyen una frontera de autenticación. Aislar primero la cuantización local. Migrar las solicitudes al servidor y retirar los proveedores externos a OpenAI en la fase 6. Ninguna llamada remota se necesitó en el laboratorio.
2. Los parámetros de bioma y los índices tienen consumidores en guardado, animación y exportación. Versionar el selector artístico antes de cambiar el valor por defecto.
3. El laboratorio genera hasta 24 hojas de 48 piezas. La caché de sesión evita regenerar al pintar, pero la primera composición y la codificación PNG síncrona necesitan mediciones antes de integrar.
4. Las juntas de la piedra y los cambios de material todavía revelan la cuadrícula en áreas extensas. Falta evaluar las transiciones de esquinas entre familias y las animaciones.
