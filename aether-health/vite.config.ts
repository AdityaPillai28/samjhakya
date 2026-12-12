import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// In production SamjhaKya's server hosts this app at /hospital/ (same origin, so /api needs no CORS).
// In development it runs on :5180 and /api is proxied to the SamjhaKya server on :3000.
const SAMJHAKYA_API = process.env.SAMJHAKYA_API ?? 'http://localhost:3000';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/hospital/' : '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      // SamjhaKya's shared model and risk score, used as-is (one source of truth).
      '@sk': path.resolve(__dirname, '../src/shared'),
    },
  },
  server: {
    port: 5180,
    fs: { allow: ['..'] },
    proxy: { '/api': SAMJHAKYA_API },
  },
  preview: { port: 4180, proxy: { '/api': SAMJHAKYA_API } },
  build: {
    outDir: '../dist/hospital',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          motion: ['framer-motion'],
        },
      },
    },
  },
}));
