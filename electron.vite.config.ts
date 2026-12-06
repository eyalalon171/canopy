import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {},
  preload: {
    // A sandboxed preload must be CommonJS (ADR 0007).
    build: { rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } },
  },
  renderer: {
    plugins: [react()],
    // The licences of the packages bundled into the window, which the packaged app ships (sprint 4.1, P3). Main and
    // preload bundle none: node-pty stays a package of its own.
    build: { license: { fileName: 'third-party-licenses.md' } },
  },
});
