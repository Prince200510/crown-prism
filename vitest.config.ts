import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@crownprism/shared-types': path.resolve(__dirname, 'packages/shared-types/src/index.ts'),
      '@crownprism/file-validation': path.resolve(__dirname, 'packages/file-validation/src/index.ts'),
      '@crownprism/tool-registry': path.resolve(__dirname, 'packages/tool-registry/src/index.ts'),
      '@crownprism/design-system': path.resolve(__dirname, 'packages/design-system/src/index.ts'),
      '@crownprism/browser-processing': path.resolve(__dirname, 'packages/browser-processing/src/index.ts'),
      '@crownprism/workflow-engine': path.resolve(__dirname, 'packages/workflow-engine/src/index.ts')
    }
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node'
  }
});
