import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isNumberInRange, isOneOf, readStoredJson, useLocalStorageState } from './storage'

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
