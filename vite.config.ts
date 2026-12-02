import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    forwardConsole: false,
    watch: { ignored: ['**/.local-data/**', '**/.test-data/**', '**/test-results/**', '**/playwright-report/**', '**/docs/history/s01/screenshots/**'] },
    fs: { deny: ['**/.env', '**/.env.*', '**/*.{crt,pem,key}', '**/.git/**', '**/.local-data/**', '**/.test-data/**', '**/*.sqlite*', '**/server.lock'] },
  },
  build: { outDir: 'dist/client', emptyOutDir: true },
});
