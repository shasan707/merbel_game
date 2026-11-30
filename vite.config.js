import { defineConfig } from 'vite';

export default defineConfig({
  base: './',                       // relative asset paths: works on any host and inside a mobile app shell
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
  server: { host: true },           // reachable from phones on the same Wi-Fi
});
