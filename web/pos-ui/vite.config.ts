import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  preview: {
    host: '0.0.0.0',
    port: 4173
  },
  server: {
    host: '0.0.0.0',
    port: 4173
  },
  test: {
    coverage: {
      exclude: ['src/test/setup.ts', 'src/vite-env.d.ts'],
      include: [
        'src/app/cart.ts',
        'src/offline/sync-queue.ts',
        'src/print/receipt-templates.ts',
        'src/services/sale-workflow.ts'
      ],
      provider: 'v8',
      reporter: ['text', 'html'],
      thresholds: {
        branches: 85,
        functions: 90,
        lines: 90,
        statements: 90
      }
    },
    environment: 'jsdom',
    globals: true,
    include: ['test/unit/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts']
  }
});
