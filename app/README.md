# Kharos · cliente (React + Vite)

## Variables de entorno

Vite las incrusta en el bundle **al compilar** (`npm run build`): cambiarlas exige volver a
compilar y desplegar. Plantilla en [`.env.example`](./.env.example).

| Variable | Para qué | Obligatoria |
| --- | --- | --- |
| `VITE_SERVER_URL` | Dirección del servidor Socket.io (Render), con `https://` y sin barra final, p. ej. `https://kharos-server.onrender.com` | Sí en producción. En `npm run dev`, si falta, usa `http://localhost:3001` |
| `VITE_PUBLIC_URL` | Dirección pública del juego web, para los enlaces de invitación `?room=CODE` | No en la web (usa el origen de la página). Sí en Capacitor |

Si una build de producción no lleva `VITE_SERVER_URL`, el menú Online muestra
«Servidor online no configurado» en lugar de intentar `localhost`. Si la página va por
`https://` y la URL del servidor es `http://`, avisa de que el navegador la bloqueará.

### Cloudflare (Workers con assets estáticos)

La build se hace en Cloudflare, así que las variables deben estar disponibles **durante la
build**, no solo en tiempo de ejecución:

1. Panel de Cloudflare → Workers & Pages → `kharos-game` → **Settings** → **Build** →
   **Variables and secrets** (variables de build).
2. Añade `VITE_SERVER_URL` = `https://<tu-servicio>.onrender.com` y
   `VITE_PUBLIC_URL` = `https://<tu-dominio-del-juego>`.
3. Lanza un nuevo despliegue (las variables solo entran en builds nuevas).

Las «Variables» de runtime del Worker (`wrangler.jsonc` → `vars`) **no** llegan al bundle de
Vite: no sirven para esto.

Si compilas en local y subes con `wrangler deploy`, crea `app/.env.production.local` con las dos
variables antes de `npm run build`.

### Capacitor (iOS / Android)

La app nativa empaqueta el `dist/` compilado en tu máquina:

```sh
cd app
cp .env.example .env.production.local   # y rellena las dos variables
npm run build
npx cap sync
```

`VITE_PUBLIC_URL` es necesaria aquí: dentro de la app la página vive en una dirección privada
(`capacitor://localhost`, `https://localhost`) que no sirve como enlace de invitación.
El servidor debe ir por `https://` (Android e iOS bloquean `http://` por defecto).

## Scripts

- `npm run dev` — servidor de desarrollo (con `cd ../server && npm run dev` para el online).
- `npm test` — tests (Vitest).
- `npm run build` — typecheck + build de producción en `dist/`.

---

## Plantilla original (React + TypeScript + Vite)

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
