import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// El servidor de desarrollo redirige las llamadas a /api hacia el backend
export default defineConfig({
    plugins: [react()],
    server: {
        port: 5173,
        proxy: {
            '/api': {
                target: 'http://127.0.0.1:8000',
                changeOrigin: true,
            },
        },
    },
});
