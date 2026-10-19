import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isNumberInRange,
  isOneOf,
  readStoredJson,
  removeStoredValue,
  useLocalStorageState,
  writeStoredJson,
} from './storage'

const KEY = 'pokermath.test.value'
const isPercent = isNumberInRange(0, 100)
const isMode = isOneOf(['clean', 'client'] as const)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('test environment', () => {
  it('runs against a working jsdom localStorage on every Node version', () => {
    expect(typeof window.localStorage).toBe('object')

    window.localStorage.setItem(KEY, '"x"')

    expect(window.localStorage.getItem(KEY)).toBe('"x"')
    expect(window.localStorage.length).toBe(1)

    window.localStorage.removeItem(KEY)

    expect(window.localStorage.getItem(KEY)).toBeNull()
  })
})

describe('isNumberInRange', () => {
  it.each([
    [50, true],
    [0, true],
    [100, true],
    [37.5, true],
    [100.01, false],
    [-0.01, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
    [Number.NEGATIVE_INFINITY, false],
    ['50', false],
    [null, false],
    [undefined, false],
    [true, false],
    [[50], false],
    [{ value: 50 }, false],
  ])('accepts %j in 0..100: %s', (value, expected) => {
    expect(isPercent(value)).toBe(expected)
  })
})

describe('isOneOf', () => {
  it.each([
    ['clean', true],
    ['client', true],
    ['banana', false],
    ['Clean', false],
    ['', false],
    [1, false],
    [null, false],
    [['clean'], false],
  ])('accepts %j: %s', (value, expected) => {
    expect(isMode(value)).toBe(expected)
  })
})

describe('readStoredJson', () => {
  it('returns the fallback when nothing is stored, calling a lazy fallback once', () => {
    const lazyFallback = vi.fn(() => 24)

    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
    expect(readStoredJson(KEY, lazyFallback, isPercent)).toBe(24)
    expect(lazyFallback).toHaveBeenCalledTimes(1)
  })

  it('returns a valid stored value, including falsy ones', () => {
    window.localStorage.setItem(KEY, '37.5')
    expect(readStoredJson(KEY, 7, isPercent)).toBe(37.5)

    window.localStorage.setItem(KEY, '0')
    expect(readStoredJson(KEY, 7, isPercent)).toBe(0)
  })

  it('falls back on text that is not JSON', () => {
    for (const stored of ['{not json', '', 'undefined', 'NaN', '12 34']) {
      window.localStorage.setItem(KEY, stored)

      expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
    }
  })

  it('falls back on JSON of the wrong type', () => {
    for (const stored of ['"abc"', '"50"', '{"a":1}', '[50]', 'true', 'null']) {
      window.localStorage.setItem(KEY, stored)

      expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
    }
  })

  it('falls back on NaN and Infinity, which JSON stores as null or overflows', () => {
    // JSON.stringify turns NaN and Infinity into the text "null".
    expect(JSON.stringify(Number.NaN)).toBe('null')
    expect(JSON.stringify(Number.POSITIVE_INFINITY)).toBe('null')

    window.localStorage.setItem(KEY, JSON.stringify(Number.NaN))
    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)

    // JSON.parse('1e999') overflows to Infinity.
    window.localStorage.setItem(KEY, '1e999')
    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
  })

  it('falls back on numbers outside the allowed range', () => {
    for (const stored of ['-5', '100.5', '-0.001']) {
      window.localStorage.setItem(KEY, stored)

      expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
    }
  })

  it('falls back on a string outside the allowed set', () => {
    window.localStorage.setItem(KEY, '"weird"')
    expect(readStoredJson(KEY, 'clean', isMode)).toBe('clean')

    window.localStorage.setItem(KEY, '"client"')
    expect(readStoredJson(KEY, 'clean', isMode)).toBe('client')
  })

  it('falls back when reading from storage throws', () => {
    window.localStorage.setItem(KEY, '50')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage is blocked')
    })

    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
  })

  it('falls back when the browser has no localStorage at all', () => {
    vi.stubGlobal('localStorage', undefined)

    expect(typeof window.localStorage).toBe('undefined')
    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
  })
})

describe('useLocalStorageState', () => {
  it('starts from the fallback and saves it', () => {
    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    expect(result.current[0]).toBe(7)
    expect(window.localStorage.getItem(KEY)).toBe('7')
  })

  it('keeps a valid stored value untouched on load', () => {
    window.localStorage.setItem(KEY, '55')

    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    expect(result.current[0]).toBe(55)
    expect(window.localStorage.getItem(KEY)).toBe('55')
  })

  it('round-trips a new value through storage and a remount', () => {
    const first = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    act(() => {
      first.result.current[1](42)
    })

    expect(first.result.current[0]).toBe(42)
    expect(window.localStorage.getItem(KEY)).toBe('42')

    first.unmount()

    const second = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    expect(second.result.current[0]).toBe(42)
  })

  it('supports functional updates', () => {
    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    act(() => {
      result.current[1]((current) => current + 1)
      result.current[1]((current) => current * 2)
    })

    // (7 + 1) * 2
    expect(result.current[0]).toBe(16)
    expect(window.localStorage.getItem(KEY)).toBe('16')
  })

  it('replaces an invalid stored value with the fallback and heals the storage', () => {
    for (const stored of ['{not json', '"x"', 'null', '-5', '1e999', '{"a":1}']) {
      window.localStorage.setItem(KEY, stored)

      const { result, unmount } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

      expect(result.current[0]).toBe(7)
      expect(window.localStorage.getItem(KEY)).toBe('7')

      unmount()
    }
  })

  it('stores each key separately', () => {
    const a = renderHook(() => useLocalStorageState('pokermath.test.a', 1, isPercent))
    const b = renderHook(() => useLocalStorageState('pokermath.test.b', 2, isPercent))

    act(() => {
      a.result.current[1](10)
    })

    expect(a.result.current[0]).toBe(10)
    expect(b.result.current[0]).toBe(2)
    expect(window.localStorage.getItem('pokermath.test.a')).toBe('10')
    expect(window.localStorage.getItem('pokermath.test.b')).toBe('2')
  })

  it('keeps working in memory when writing to storage fails', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    })

    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    act(() => {
      result.current[1](42)
    })

    expect(result.current[0]).toBe(42)
  })

  it('works in memory when the browser has no localStorage at all', () => {
    vi.stubGlobal('localStorage', undefined)

    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    act(() => {
      result.current[1](42)
    })

    expect(result.current[0]).toBe(42)
  })
})

// Browsers that block site data (and sandboxed frames) throw a SecurityError from merely
// reading `window.localStorage`, before any method is called.
function blockStorageAccess() {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
  const reads = { count: 0 }

  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      reads.count += 1
      throw new DOMException(
        "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.",
        'SecurityError',
      )
    },
  })

  return {
    reads,
    restore() {
      if (original === undefined) {
        Reflect.deleteProperty(window, 'localStorage')
      } else {
        Object.defineProperty(window, 'localStorage', original)
      }
    },
  }
}

describe('storage that the browser refuses to hand out', () => {
  let blocked: ReturnType<typeof blockStorageAccess> | null = null

  afterEach(() => {
    blocked?.restore()
    blocked = null
  })

  it('is really blocked in this test, and comes back afterwards', () => {
    blocked = blockStorageAccess()

    expect(() => window.localStorage).toThrow(/Access is denied/)

    blocked.restore()
    blocked = null

    expect(typeof window.localStorage).toBe('object')
  })

  it('reads the fallback when merely reading the localStorage property throws', () => {
    blocked = blockStorageAccess()

    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
    expect(readStoredJson(KEY, () => 24, isPercent)).toBe(24)
  })

  it('writes and removes without throwing when the property read throws', () => {
    blocked = blockStorageAccess()

    expect(() => writeStoredJson(KEY, 42)).not.toThrow()
    expect(() => removeStoredValue(KEY)).not.toThrow()
  })

  it('keeps useLocalStorageState working in memory when the property read throws', () => {
    blocked = blockStorageAccess()

    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    expect(result.current[0]).toBe(7)

    act(() => {
      result.current[1](42)
    })

    expect(result.current[0]).toBe(42)

    act(() => {
      result.current[1]((current) => current + 1)
    })

    expect(result.current[0]).toBe(43)
  })

  it('keeps working after the browser starts refusing in the middle of a session', () => {
    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    expect(window.localStorage.getItem(KEY)).toBe('7')

    blocked = blockStorageAccess()

    act(() => {
      result.current[1](42)
    })

    expect(result.current[0]).toBe(42)

    blocked.restore()
    blocked = null

    // The refused write left the old text where it was.
    expect(window.localStorage.getItem(KEY)).toBe('7')
  })

  it('treats a localStorage that is null like a missing one', () => {
    vi.stubGlobal('localStorage', null)

    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)
    expect(() => writeStoredJson(KEY, 42)).not.toThrow()
    expect(() => removeStoredValue(KEY)).not.toThrow()
  })
})

describe('storage methods that throw', () => {
  it('survives a getItem that throws a SecurityError', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })

    expect(readStoredJson(KEY, 7, isPercent)).toBe(7)

    const { result } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

    expect(result.current[0]).toBe(7)
  })

  it('survives a setItem that throws a SecurityError or a full-quota error', () => {
    for (const name of ['SecurityError', 'QuotaExceededError']) {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('refused', name)
      })

      expect(() => writeStoredJson(KEY, 42)).not.toThrow()

      const { result, unmount } = renderHook(() => useLocalStorageState(KEY, 7, isPercent))

      act(() => {
        result.current[1](42)
      })

      expect(result.current[0]).toBe(42)

      unmount()
      vi.restoreAllMocks()
    }
  })

  it('survives a removeItem that throws', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })

    expect(() => removeStoredValue(KEY)).not.toThrow()
  })

  it('survives a value JSON cannot write', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular

    expect(() => writeStoredJson(KEY, circular)).not.toThrow()
    expect(() => writeStoredJson(KEY, 10n)).not.toThrow()
  })

  it('writes and removes a value when storage works', () => {
    writeStoredJson(KEY, 42)

    expect(window.localStorage.getItem(KEY)).toBe('42')

    removeStoredValue(KEY)

    expect(window.localStorage.getItem(KEY)).toBeNull()
  })
})
