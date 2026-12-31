import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// Node 25+ turns on an experimental built-in `localStorage` by default. Without
// --localstorage-file it is `undefined`, and in the test workers it shadows the Storage
// that jsdom provides, so every persistence test would silently run without storage.
// Switch the built-in off in the workers so tests use jsdom's real Storage on any Node.
// The flag is unknown to Node < 22.4 (and a bad flag would crash the worker), so pass
// it only where Node recognises it.
const webStorageExecArgv = process.allowedNodeEnvironmentFlags.has('--experimental-webstorage')
  ? ['--no-experimental-webstorage']
  : []

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    execArgv: webStorageExecArgv,
    setupFiles: './src/test/setup.ts',
    css: true,
    exclude: [...configDefaults.exclude, 'tests/**'],
  },
})
