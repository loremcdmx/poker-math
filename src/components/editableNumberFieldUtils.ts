import { formatDecimal } from '../lib/formatters'
import { cleanFloat } from '../lib/pokerMath'

/**
 * What a text in a number field means.
 * - `empty`: nothing typed.
 * - `partial`: only a sign, a currency sign or a lone separator so far ("-", "$", ","),
 *   which is a number still being typed, not a mistake.
 * - `invalid`: not a number at all ("abc", "12abc", "0x10", "1e3", "1,2,3").
 * - `number`: the value. "12,500" has two readings, twelve and a half (a decimal comma, the
 *   ru convention) or twelve thousand five hundred (a thousands comma, as poker clients
 *   print it). It is read the first way and `asThousands` carries the other reading, so the
 *   field can say which one it used.
 */
export type NumberInput =
  | { kind: 'empty' }
  | { kind: 'partial' }
  | { kind: 'invalid' }
  | { kind: 'number'; value: number; asThousands?: number }

const CURRENCY_SIGNS = '$€£₽¥'
const LEADING_DECORATION = new RegExp(`^[${CURRENCY_SIGNS}]+`)
const TRAILING_DECORATION_SIGNS = `%${CURRENCY_SIGNS}`
const PLAIN_NUMBER_DRAFT = /^[+-]?\d*([.,]\d*)?$/

// Everything that is not part of a number and is not worth a complaint: white space of any
// width, and the invisible marks that chats and web pages put into copied text (zero-width
// spaces and joiners, direction marks, embeddings and isolates, the soft hyphen, the Arabic
// letter mark, the invisible math operators). A number pasted with a direction mark in front
// of it is still that number.
const IGNORED_CHARACTERS =
  /[\s\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g

/** Cuts the "%" and currency signs off the end in one pass, so the cost grows with the text, not with its square. */
function withoutTrailingDecoration(text: string) {
  let end = text.length

  while (end > 0 && TRAILING_DECORATION_SIGNS.includes(text[end - 1])) {
    end -= 1
  }

  return text.slice(0, end)
}

/** Splits a typed or pasted text into its sign and the body, without spaces, currency signs and "%". */
function unwrapInput(rawValue: string) {
  const compact = rawValue.replace(IGNORED_CHARACTERS, '').replace(/−/g, '-')
  const sign = compact.startsWith('-') || compact.startsWith('+') ? compact[0] : ''
  const body = withoutTrailingDecoration(compact.slice(sign.length).replace(LEADING_DECORATION, ''))

  return { empty: compact === '', sign, body }
}

/** True for "1,000" and "1.000.000": a group of one to three digits, then groups of exactly three. */
function isThousandsGrouped(text: string, separator: ',' | '.') {
  const escaped = separator === '.' ? '\\.' : ','

  return new RegExp(`^\\d{1,3}(${escaped}\\d{3})+$`).test(text)
}

/** The pieces of a number body, with the thousands separators already folded away. */
type NumberParts = {
  /** The text after the decimal separator, exactly as typed ("" for a trailing separator). */
  fraction: string
  /** The digits before the decimal separator ("" for ",5"). */
  integer: string
  /** True when the only separator in the text is `separator`, so "12,500" could also be 12 500. */
  lone: boolean
  /** The decimal separator as typed, or `null` when the number has none. */
  separator: ',' | '.' | null
}

/** Reads a body of digits and separators; `null` when it is not a number. */
function splitNumberBody(body: string): NumberParts | null {
  if (!/^[\d.,]+$/.test(body)) {
    return null
  }

  const hasDot = body.includes('.')
  const hasComma = body.includes(',')

  if (hasDot && hasComma) {
    // "1.000,50" and "1,000.50": the separator that comes last is the decimal one.
    const separator = body.lastIndexOf('.') > body.lastIndexOf(',') ? '.' : ','
    const groupSeparator = separator === '.' ? ',' : '.'
    const [integerPart, fraction, ...extra] = body.split(separator)

    if (extra.length > 0 || !isThousandsGrouped(integerPart, groupSeparator)) {
      return null
    }

    return { fraction, integer: integerPart.split(groupSeparator).join(''), lone: false, separator }
  }

  if (!hasDot && !hasComma) {
    return { fraction: '', integer: body, lone: false, separator: null }
  }

  const separator = hasDot ? '.' : ','
  const parts = body.split(separator)

  if (parts.length > 2) {
    // "1,000,000": only thousands groups are allowed to repeat.
    if (!isThousandsGrouped(body, separator)) {
      return null
    }

    return { fraction: '', integer: parts.join(''), lone: false, separator: null }
  }

  return { fraction: parts[1], integer: parts[0], lone: true, separator }
}

export function interpretNumberInput(rawValue: string): NumberInput {
  const { empty, sign, body } = unwrapInput(rawValue)

  if (empty) {
    return { kind: 'empty' }
  }

  if (body === '' || body === '.' || body === ',') {
    return { kind: 'partial' }
  }

  const parts = splitNumberBody(body)

  if (parts === null) {
    return { kind: 'invalid' }
  }

  const integer = parts.integer === '' ? '0' : parts.integer
  const value = Number(`${sign}${parts.separator === null ? integer : `${integer}.${parts.fraction}`}`)

  if (!Number.isFinite(value)) {
    return { kind: 'invalid' }
  }

  if (parts.lone && parts.fraction.length === 3 && /^[1-9]\d{0,2}$/.test(parts.integer)) {
    return { asThousands: Number(`${sign}${parts.integer}${parts.fraction}`), kind: 'number', value }
  }

  return { kind: 'number', value }
}

export function parseInputNumber(rawValue: string) {
  const input = interpretNumberInput(rawValue)

  return input.kind === 'number' ? input.value : null
}

/** How a number is written into a field: a decimal comma, no float noise, no digit grouping. */
export function formatFieldNumber(value: number) {
  return String(cleanFloat(value)).replace('.', ',')
}

/**
 * Cleans the text of a field while it is being typed or pasted: spaces, "%" and currency
 * signs go, thousands separators are folded away, leading zeros are dropped. A text that is
 * not a number is returned as it is so the user can see what they typed.
 */
export function normalizeInputNumberDraft(rawValue: string) {
  const trimmedValue = rawValue.trim()

  if (trimmedValue === '') {
    return ''
  }

  const { sign, body: unsignedValue } = unwrapInput(trimmedValue)

  if (!PLAIN_NUMBER_DRAFT.test(`${sign}${unsignedValue}`)) {
    // More than one separator: thousands separators are folded away. Nothing else is
    // touched, in particular not the decimal separator, a trailing one, or the zeros after
    // it: the next key the user presses goes right behind them ("10,000." is "10000.", and
    // a "0" typed next must be a decimal, not one more digit of the integer).
    const parts = splitNumberBody(unsignedValue)

    return parts === null
      ? trimmedValue
      : `${sign}${parts.integer}${parts.separator === null ? '' : `${parts.separator}${parts.fraction}`}`
  }

  const separatorMatch = unsignedValue.match(/[.,]/)

  if (separatorMatch === null) {
    return `${sign}${unsignedValue.replace(/^0+(?=\d)/, '')}`
  }

  const separatorIndex = separatorMatch.index ?? unsignedValue.length
  const integerPart = unsignedValue.slice(0, separatorIndex)
  const fractionalPart = unsignedValue.slice(separatorIndex + 1)
  const separator = separatorMatch[0]

  if (integerPart === '') {
    return `${sign}${unsignedValue}`
  }

  return `${sign}${integerPart.replace(/^0+(?=\d)/, '')}${separator}${fractionalPart}`
}

/** Says out loud that the number the field uses is not the number that was typed. */
export function describeAdjustment(parsed: number, applied: number, min: number, max: number) {
  if (parsed < min) {
    return `Минимум ${formatDecimal(min)} — в расчёте ${formatDecimal(applied)}`
  }

  if (parsed > max) {
    return `Максимум ${formatDecimal(max)} — в расчёте ${formatDecimal(applied)}`
  }

  if (applied !== parsed) {
    return `Только целые — в расчёте ${formatDecimal(applied)}`
  }

  return null
}

/**
 * The separator in "12,500" was read as a decimal one; tell the user, who may have meant
 * thousands, and name the character they actually typed (a dot is not a comma).
 */
export function describeCommaReading(text: string, asDecimal: number, asThousands: number) {
  const separatorName = text.includes('.') ? 'точки' : 'запятой'

  return `«${text}» прочитано как ${formatDecimal(asDecimal)}. Если это ${formatDecimal(asThousands)}, впиши без ${separatorName}.`
}
