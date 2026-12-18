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
  },
});
