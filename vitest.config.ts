import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    globals: false,
    coverage: {
      provider: 'v8',
      include: [
        'src/lib/**/*.ts',
        'src/services/**/*.ts',
        'src/validators/**/*.ts',
        'src/repositories/**/*.ts',
      ],
      all: true,
      thresholds: {
        lines: 90,
        branches: 90,
        'src/lib/**/*.ts': { lines: 90, branches: 90 },
        'src/services/**/*.ts': { lines: 90, branches: 90 },
        'src/validators/**/*.ts': { lines: 90, branches: 90 },
        'src/repositories/**/*.ts': { lines: 90, branches: 90 },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
