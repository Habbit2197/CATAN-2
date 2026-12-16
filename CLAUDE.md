# Islas de Obsidiana (CATAN-2)
- `app/`: Cliente React + Vite + TypeScript (Cloudflare Workers + Capacitor iOS/Android).
- `server/`: Servidor autoritativo Node.js + Socket.io en Render.
- Regla crítica: No romper los eventos Socket.io ni las interfaces compartidas en `app/src/core/` que importa `server/`.
- Verificación obligatoria tras cada cambio visual: ejecutar `cd app && npm run build`.
