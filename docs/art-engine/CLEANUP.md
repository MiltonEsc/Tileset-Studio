# Limpieza realizada

- de6338d retiró App.jsx.bak, los dos test_env dirigidos a un hash de build antiguo, el stub test_gemini, check_error basado en Puppeteer sin instalar, generateSolidTile sin consumidores, importaciones y cálculos muertos. Se retiró @pixi/react del manifiesto, lockfile y manualChunks. PixiJS permanece. npm retiró 13 paquetes locales en total.
- 4a047ac retiró BiomeGallery, BiomeCard, BiomeCardPreview, SavedTilesetCard, PixIcon y su catálogo. No existían rutas de importación desde la aplicación activa. Las vistas delegaban en callbacks, sin borrar datos.
- Se preservaron AssetProceduralPanel y LevelStorage para revisión. No se tocaron proyectos, almacenamiento, backend ni migraciones.

[Inventario](../audit/feature-inventory.md) · [Deuda](../audit/technical-debt.md)

## Revisión de fase 4

Se retiraron AssetProceduralPanel y LevelStorage tras comprobar que ninguna ruta de la aplicación los importaba. LevelsWorkspace conserva los controles activos de guardado, carga y borrado. El generador proceduralProps permanece conectado a profileArt. Las dos pruebas visuales ahora usan compareTerrain para emparejar sus capturas.
