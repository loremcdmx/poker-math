import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import { formatDecimal } from '../lib/formatters'
import { cleanFloat, sanitizeNumber } from '../lib/pokerMath'
import {
  describeAdjustment,
  describeCommaReading,
  formatFieldNumber,
  interpretNumberInput,
  normalizeInputNumberDraft,
  parseInputNumber,
} from './editableNumberFieldUtils'

type EditableNumberFieldProps = {
  ariaLabel?: string
  className?: string
  disabled?: boolean
  inputMax?: number
  inputMin?: number
  /** Whole numbers only: a typed 37,5 is used as 38 and the field says so. */
  integer?: boolean
  label: string
  onValueChange: (value: number) => void
  placeholder?: string
  sanitizeMax?: number
  sanitizeMin?: number
  step?: number
  /** `null` is an empty field, for an answer nobody has typed yet. */
  value: number | null
}

type Notice = { invalid: boolean; message: string }

type Resolution =
  | { kind: 'keep'; notice: Notice | null }
  | { kind: 'commit'; notice: Notice | null; value: number }

export function EditableNumberField({
  ariaLabel,
  className = 'number-field',
  disabled = false,
  inputMax,
  inputMin,
  integer = false,
  label,
  onValueChange,
  placeholder,
  sanitizeMax = 100000,
  sanitizeMin = 0.01,
  step = 1,
  value,
}: EditableNumberFieldProps) {
  const fieldRef = useRef<HTMLLabelElement | null>(null)
  const labelId = useId()
  const hintId = useId()
  const displayText = value === null ? '' : formatFieldNumber(value)
  const [draftValue, setDraftValue] = useState(displayText)
  const [isEditing, setIsEditing] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const pendingInternalValueRef = useRef<number | null>(null)
  const skipBlurRef = useRef(false)

  useEffect(() => {
    if (pendingInternalValueRef.current === value) {
      pendingInternalValueRef.current = null
      return
    }

    pendingInternalValueRef.current = null
    setDraftValue(value === null ? '' : formatFieldNumber(value))
    setNotice(null)
  }, [value])

  // What the field does with a text. While typing, a text that is not a number yet leaves
  // the current value alone and says why. When the user leaves the field, anything that is
  // not a number goes back to the value in use, with a note, never to a made-up minimum.
  const resolveDraft = useCallback(
    (text: string, leaving: boolean): Resolution => {
      const input = interpretNumberInput(text)
      const current = value === null ? null : formatDecimal(value)
      const staysAt = current === null ? '' : `, осталось ${current}`

      if (input.kind === 'number') {
        const rounded = integer ? Math.round(input.value) : input.value
        const applied = sanitizeNumber(rounded, value ?? sanitizeMin, sanitizeMin, sanitizeMax)
        const adjustment = describeAdjustment(input.value, applied, sanitizeMin, sanitizeMax)
        const message =
          adjustment ??
          (input.asThousands === undefined
            ? null
            : describeCommaReading(text.trim(), input.value, input.asThousands))

        return {
          kind: 'commit',
          notice: message === null ? null : { invalid: false, message },
          value: applied,
        }
      }

      if (input.kind === 'empty') {
        return {
          kind: 'keep',
          notice:
            leaving && current !== null
              ? { invalid: false, message: `Поле было пустым${staysAt}` }
              : null,
        }
      }

      if (input.kind === 'partial' && !leaving) {
        return { kind: 'keep', notice: null }
      }

      return {
        kind: 'keep',
        notice: {
          invalid: true,
          message: leaving ? `«${text.trim()}» — не число${staysAt}` : `Не число${staysAt}`,
        },
      }
    },
    [integer, sanitizeMax, sanitizeMin, value],
  )

  const commit = useCallback(
    (nextValue: number) => {
      if (nextValue === value) {
        return
      }

      pendingInternalValueRef.current = nextValue
      onValueChange(nextValue)
    },
    [onValueChange, value],
  )

  const commitDraft = useCallback(
    (keepEditing: boolean) => {
      // A text that was never touched is not an edit: focusing a field and leaving it must
      // not round 33,33 to 33 or turn an empty answer into a number.
      if (draftValue === displayText) {
        setIsEditing(keepEditing)
        return
      }

      const resolution = resolveDraft(draftValue, true)

      if (resolution.kind === 'commit') {
        commit(resolution.value)
        setDraftValue(formatFieldNumber(resolution.value))
      } else {
        setDraftValue(displayText)
      }

      setNotice(resolution.notice)
      setIsEditing(keepEditing)
    },
    [commit, displayText, draftValue, resolveDraft],
  )

  useEffect(() => {
    if (!isEditing) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target

      if (!(target instanceof Node) || fieldRef.current?.contains(target)) {
        return
      }

      skipBlurRef.current = true
      commitDraft(false)
    }

    window.addEventListener('pointerdown', handlePointerDown, true)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [commitDraft, isEditing])

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const nextDraft = normalizeInputNumberDraft(event.target.value)
    setDraftValue(nextDraft)

    const resolution = resolveDraft(nextDraft, false)
    setNotice(resolution.notice)

    if (resolution.kind === 'commit') {
      commit(resolution.value)
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      commitDraft(true)
      return
    }

    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return
    }

    event.preventDefault()

    const start = parseInputNumber(draftValue) ?? value ?? sanitizeMin
    const direction = event.key === 'ArrowUp' ? 1 : -1
    const target = cleanFloat(start + direction * step)
    const stepped = sanitizeNumber(
      integer ? Math.round(target) : target,
      sanitizeMin,
      sanitizeMin,
      sanitizeMax,
    )

    setIsEditing(true)
    setDraftValue(formatFieldNumber(stepped))
    setNotice(null)
    commit(stepped)
  }

  return (
    <label className={className} ref={fieldRef}>
      <span id={labelId}>{label}</span>
      <input
        aria-describedby={notice === null ? undefined : hintId}
        aria-invalid={notice?.invalid ? true : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel === undefined ? labelId : undefined}
        autoComplete="off"
        disabled={disabled}
        inputMode="decimal"
        max={inputMax}
        min={inputMin}
        onBlur={() => {
          if (skipBlurRef.current) {
            skipBlurRef.current = false
            return
          }

          commitDraft(false)
        }}
        onChange={handleChange}
        onFocus={() => {
          // A press outside this field sets the flag to swallow the blur it causes. Some
          // presses cause none (the field was disabled while it had focus, as after a drill
          // answer is checked), and the flag must not wait for a blur of some later visit.
          skipBlurRef.current = false
          setDraftValue(displayText)
          setIsEditing(true)
          setNotice(null)
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        step={step}
        type="text"
        value={isEditing ? draftValue : displayText}
      />
      {notice === null ? null : (
        <small
          className={notice.invalid ? 'field-hint is-invalid' : 'field-hint'}
          id={hintId}
          role="status"
        >
          {notice.message}
        </small>
      )}
    </label>
  )
}
