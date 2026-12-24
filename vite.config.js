// filepath: /vite.config.js
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

function createNoJekyllPlugin() {
  return {
    name: 'create-docs-nojekyll',
    closeBundle() {
      const docsDir = path.resolve(process.cwd(), 'docs');
      fs.mkdirSync(docsDir, { recursive: true });
      fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), createNoJekyllPlugin()],
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    sourcemap: false,
    minify: 'esbuild',
    target: 'es2020',
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
  },
});
