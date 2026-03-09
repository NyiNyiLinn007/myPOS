import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'app/application/**/*.ts',
        'app/domain/errors.ts',
        'app/infra/local-token-service.ts',
        'app/infra/audit-checksum-service.ts',
        'app/http/client-auth-middleware.ts',
        'drivers/escpos/encoder.ts',
        'rpc/protocol.ts'
      ],
      exclude: ['app/application/context.ts'],
      thresholds: {
        statements: 90,
        branches: 85,
        functions: 90,
        lines: 90
      }
    }
  }
});
