# Reglas de Arquitectura del Proyecto

1. **Separación estricta Core / UI:**
   - Todo el código dentro de `app/src/core/` DEBE ser TypeScript puro (cero imports de React, DOM, window o librerías visuales).
   - `src/core/` gestiona: coordenadas hexagonales cúbicas `(q, r, s)`, grafo de vértices (poblados/ciudades) y aristas (caminos), generación aleatoria del mapa, validación de reglas, reparto de recursos y estado inmutable de la partida.
   - Esta carpeta se reutilizará directamente en `server/` para el multijugador autoritativo con Node.js.

2. **Diseño Mobile-First + Web:**
   - Interfaz pensada para jugarse con una mano en vertical en móvil (iOS/Android con Capacitor) y centrada en pantalla en escritorio.
   - Tablero renderizado en SVG interactivo con zoom/pan táctil suave.
