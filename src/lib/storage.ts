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

/**
 * The browser's `localStorage`, or `null` when there is none for this page. Even reading the
 * property can throw (a SecurityError when the user blocks site data, or inside a sandboxed
 * frame) and some webviews hand out `null`; for the app all of that is the same as having no
 * storage: it starts with its defaults and keeps working in memory.
 */
function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null)
  } catch {
    return null
  }
}

export function readStoredJson<TValue>(
  key: string,
  fallback: TValue | (() => TValue),
  isValid: StoredValueGuard<TValue>,
) {
  const fallbackValue = getFallbackValue(fallback)
  const storage = getStorage()

  if (storage === null) {
    return fallbackValue
  }

  try {
    const storedValue = storage.getItem(key)

    if (storedValue === null) {
      return fallbackValue
    }

    const parsedValue: unknown = JSON.parse(storedValue)

    return isValid(parsedValue) ? parsedValue : fallbackValue
  } catch {
    return fallbackValue
  }
}

/** Saves a value; a refusal (blocked storage, full quota, a value JSON cannot write) is ignored so math screens keep working. */
export function writeStoredJson(key: string, value: unknown) {
  const storage = getStorage()

  if (storage === null) {
    return
  }

  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore quota, blocked-storage and serialization failures.
  }
}

/** Forgets a saved value; a refusal is ignored. */
export function removeStoredValue(key: string) {
  const storage = getStorage()

  if (storage === null) {
    return
  }

  try {
    storage.removeItem(key)
  } catch {
    // Ignore blocked-storage failures.
  }
}

export function useLocalStorageState<TValue>(
  key: string,
  fallback: TValue | (() => TValue),
  isValid: StoredValueGuard<TValue>,
) {
  const [value, setValue] = useState<TValue>(() => readStoredJson(key, fallback, isValid))

  useEffect(() => {
    writeStoredJson(key, value)
  }, [key, value])

  return [value, setValue] as const
}
