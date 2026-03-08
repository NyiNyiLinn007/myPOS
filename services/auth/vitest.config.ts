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
        'src/application/**/*.ts',
        'src/domain/**/*.ts',
        'src/infra/access-token-service.ts',
        'src/infra/audit-checksum-service.ts',
        'src/infra/opaque-token-service.ts',
        'src/infra/password-service.ts',
        'src/infra/postgres-errors.ts'
      ],
      exclude: ['src/application/context.ts'],
      thresholds: {
        statements: 90,
        branches: 85,
        functions: 90,
        lines: 90
      }
    }
  }
});
