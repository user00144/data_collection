import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'node',
    environmentOptions: {
      jsdom: {
        url: 'http://localhost:3000',
      },
    },
    poolOptions: {
      forks: {
        execArgv: ['--no-experimental-webstorage'],
      },
    },
    pool: 'forks',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
