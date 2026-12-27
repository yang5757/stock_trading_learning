import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { marketProxyPlugin } from './server/marketProxy';

export default defineConfig({
  plugins: [react(), tailwindcss(), marketProxyPlugin()],
  server: {
    port: 5173,
    strictPort: true,
  },
});
