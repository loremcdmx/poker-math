import { useEffect, useState } from 'react'

/**
 * Checks a value that came back from `JSON.parse`. Persisted state may be stale, hand
 * edited or written by another version, so nothing read from storage is trusted until a
 * guard accepts it; otherwise the caller's fallback is used.
 */
export type StoredValueGuard<TValue> = (value: unknown) => value is TValue

/** Accepts finite numbers inside `[min, max]`. `NaN` and `Infinity` are stored as `null`. */
export function isNumberInRange(min: number, max: number): StoredValueGuard<number> {
  return (value): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

/** Accepts exactly the listed string values. */
export function isOneOf<TValue extends string>(
  allowed: readonly TValue[],
): StoredValueGuard<TValue> {
  return (value): value is TValue =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

function getFallbackValue<TValue>(fallback: TValue | (() => TValue)) {
  return typeof fallback === 'function' ? (fallback as () => TValue)() : fallback
}

function canUseStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

export function readStoredJson<TValue>(
  key: string,
  fallback: TValue | (() => TValue),
  isValid: StoredValueGuard<TValue>,
) {
  const fallbackValue = getFallbackValue(fallback)

  if (!canUseStorage()) {
    return fallbackValue
  }

  try {
    const storedValue = window.localStorage.getItem(key)

    if (storedValue === null) {
      return fallbackValue
    }

    const parsedValue: unknown = JSON.parse(storedValue)

    return isValid(parsedValue) ? parsedValue : fallbackValue
  } catch {
    return fallbackValue
  }
}

export function useLocalStorageState<TValue>(
  key: string,
  fallback: TValue | (() => TValue),
  isValid: StoredValueGuard<TValue>,
) {
  const [value, setValue] = useState<TValue>(() => readStoredJson(key, fallback, isValid))

  useEffect(() => {
    if (!canUseStorage()) {
      return
    }

    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Ignore quota and serialization failures so math screens keep working.
    }
  }, [key, value])

  return [value, setValue] as const
}
