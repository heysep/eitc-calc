// 화면 검사 서버: npx vite -c scripts/qa/vite.config.ts   (토스 SDK 를 toss-mock.js 로 바꿔 끼운다)
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  cacheDir: 'node_modules/.vite-qa',
  plugins: [react()],
  resolve: { alias: [{ find: /^@apps-in-toss\/web-framework$/, replacement: fileURLToPath(new URL('./toss-mock.js', import.meta.url)) }] },
  server: { port: 4626, strictPort: true, host: '127.0.0.1' },
});
