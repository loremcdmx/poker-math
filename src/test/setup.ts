import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'

// Persistence code is only worth testing against a real, working Storage. If the runner
// does not provide one (for example Node 25+ with its built-in experimental `localStorage`
// left on, which is `undefined` without --localstorage-file), stop here with a clear
// message instead of letting every persistence test silently run without storage.
function assertWorkingLocalStorage() {
  const storage = window.localStorage as Storage | undefined
  const probeKey = '__pokermath_storage_probe__'

  try {
    if (!storage) {
      throw new Error('window.localStorage is not available')
    }

    storage.setItem(probeKey, '1')

    if (storage.getItem(probeKey) !== '1') {
      throw new Error('window.localStorage did not return what was written')
    }

    storage.removeItem(probeKey)
  } catch (error) {
    throw new Error(
      'Test setup needs a working jsdom localStorage, but it is missing or broken. ' +
        'On Node 25+ run vitest through vite.config.ts (it sets execArgv to ' +
        '--no-experimental-webstorage) and avoid pools that ignore execArgv. ' +
        `Cause: ${String(error)}`,
    )
  }
}

assertWorkingLocalStorage()

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

Object.defineProperty(window.HTMLElement.prototype, 'scrollIntoView', {
  configurable: true,
  value: vi.fn(),
})
