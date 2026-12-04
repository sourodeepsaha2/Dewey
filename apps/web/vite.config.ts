import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react()],
    define: {
      __DEWEY_API_URL__: JSON.stringify(env.VITE_API_URL || ''),
    },
    server: {
      port: 5173,
      proxy: {
        '/v1': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
        '/metrics': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  };
});
