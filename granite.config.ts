import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // src/config.ts APP_NAME과 문자 단위 동일. 딥링크 intoss://eitc.
  appName: 'eitc',
  brand: {
    displayName: '근로장려금 계산기',
    primaryColor: '#1971C2',
    icon: 'https://static.toss.im/appsintoss/61245/50cd5b3d-ad47-4b82-828e-f9c5f963e90f.png',
  },
  web: { host: 'localhost', port: 5173, commands: { dev: 'vite', build: 'vite build' } },
  permissions: [],
  outdir: 'dist',
});
