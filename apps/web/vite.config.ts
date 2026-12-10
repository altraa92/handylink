import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, host: true },
  build: {
    // dist is a symlink to local disk in Colab; never let Vite delete it.
    emptyOutDir: false,
  },
});
