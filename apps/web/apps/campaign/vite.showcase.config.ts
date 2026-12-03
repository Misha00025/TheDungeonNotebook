import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

const campaignRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: campaignRoot,
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@tdn/shared': fileURLToPath(new URL('../../packages/shared/src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 4177,
    strictPort: true,
  },
});
