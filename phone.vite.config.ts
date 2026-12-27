import { resolve } from 'node:path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Builds the page that Debrief serves to paired phones. */
export default defineConfig({
  root: 'web',
  publicDir: 'phone',
  resolve: {
    alias: { '~shared': resolve('shared'), '~': resolve('web/src') },
  },
  plugins: [
    react(),
    {
      name: 'phone-index',
      enforce: 'post',
      generateBundle(_, bundle) {
        const page = bundle['phone.html'];
        if (page) page.fileName = 'index.html';
      },
    },
  ],
  build: {
    outDir: resolve('out/phone'),
    emptyOutDir: true,
    // The page may only load files, so nothing can be put inside another one.
    assetsInlineLimit: 0,
    rollupOptions: { input: resolve('web/phone.html') },
  },
});
