import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { precacheServiceWorker } from './pwa/precache.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), precacheServiceWorker()],
  build: {
    rolldownOptions: {
      output: {
        // React hardly ever changes: apart from the game, it stays cached between releases
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
})
