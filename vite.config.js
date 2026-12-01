import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    esbuild: { jsx: 'automatic' },
    server: { strictPort: true, proxy: { '/api': 'http://127.0.0.1:' + (env.PORT || 4381) } },
  };
});
