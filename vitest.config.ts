import { defineConfig } from 'vitest/config';
import path from 'path';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@common': path.resolve(import.meta.dirname, 'src/common'),
    },
  },
  test: {
    globals: true,
    // Inline so tests can run the real store against a mocked Electron app.
    server: {deps: {inline: ['electron-store']}},
  },
});
