import { useMemo, useRef, useState } from 'react'
import { EditableNumberField } from '../components/EditableNumberField'
import { HeroActionChips } from '../components/HeroActionChips'
import {
  drillVerdictLabels,
  judgeDrillAnswer,
  quickDrillSizes,
  useDrillScore,
} from '../lib/drills'
import {
  describeRatioAccuracy,
  formatBetLabel,
  formatDecimal,
  formatExactRatio,
  formatFractionOf,
  formatInteger,
  formatPercent,
  formatRatio,
  pluralizeRu,
} from '../lib/formatters'
import {
  calculateMetrics,
  cleanFloat,
  quickPresetSizes,
  type DisplayMode,
} from '../lib/pokerMath'

type QuickModeProps = {
  betPercent: number
  displayMode: DisplayMode
  onBetPercentChange: (value: number) => void
}

const quickHeroActions = [
  { label: 'К калькулятору', href: '#quick-calculator' },
  { label: 'К цифрам', href: '#quick-summary' },
  { label: 'К дриллу', href: '#quick-drill' },
  { label: 'К мнемонике', href: '#quick-memory' },
  { label: 'К шпаргалке', href: '#quick-cheatsheet' },
]

const BET_SLIDER_MIN = 1
const BET_SLIDER_MAX = 300
const BET_SLIDER_TICKS = [1, 25, 50, 75, 100, 150, 200, 300] as const
// Labels dropped from the scale on a narrow phone, where eight of them overlap.
const BET_SLIDER_MINOR_TICKS: readonly number[] = [25, 75, 150]
const DRILL_TOLERANCE_POINTS = 1.5

type QuickMetrics = ReturnType<typeof calculateMetrics>

function sliderPositionPercent(value: number) {
  return ((value - BET_SLIDER_MIN) / (BET_SLIDER_MAX - BET_SLIDER_MIN)) * 100
}

/**
 * FE, MDF and bluff share of one bet. Percent mode prints the exact value. Fraction mode
 * prints the fraction that the on-screen mnemonic ("риск 3, награда 8") gives, so the
 * numbers on one screen agree and add up, with "≈" in front when the bet itself had to be
 * rounded to that fraction.
 */
function formatMetricShare(
  metrics: QuickMetrics,
  kind: 'bluff' | 'fe' | 'mdf',
  mode: DisplayMode,
) {
  if (mode === 'percent') {
    return formatPercent(
      kind === 'fe' ? metrics.breakEvenFe : kind === 'mdf' ? metrics.mdf : metrics.bluffShare,
    )
  }

  const fraction =
    kind === 'fe'
      ? metrics.feFraction
      : kind === 'mdf'
        ? metrics.mdfFraction
        : metrics.bluffShareFraction

  return formatFractionOf(fraction, !metrics.betFractionExact)
}

function formatMetricRatio(metrics: QuickMetrics) {
  return formatRatio(
    metrics.valueToBluff.numerator,
    metrics.valueToBluff.denominator,
    !metrics.betFractionExact,
  )
}

export function QuickMode({
  betPercent,
  displayMode,
  onBetPercentChange,
}: QuickModeProps) {
  const [drillMultiple, setDrillMultiple] = useState<number>(0.75)
  const [drillGuess, setDrillGuess] = useState<number | null>(null)
  const drill = useDrillScore()
  const nextDrillButtonRef = useRef<HTMLButtonElement>(null)
  const betMultiple = betPercent / 100
  const metrics = calculateMetrics(betMultiple)
  const betIsRounded = !metrics.betFractionExact
  const approxMark = betIsRounded ? '≈ ' : ''
  const drillMetrics = useMemo(() => calculateMetrics(drillMultiple), [drillMultiple])
  const ratioAccuracy = describeRatioAccuracy(
    metrics.valueToBluff.numerator,
    metrics.valueToBluff.denominator,
    metrics.valuePerBluff,
  )
  const feText = formatMetricShare(metrics, 'fe', displayMode)
  const mdfText = formatMetricShare(metrics, 'mdf', displayMode)
  const ratioText = formatMetricRatio(metrics)
  // Percent mode rounds FE and MDF one by one, so the printed pair can miss 100% by a tenth.
  const percentSumExact =
    Math.abs(
      Math.round(metrics.breakEvenFe * 1000) / 10 + Math.round(metrics.mdf * 1000) / 10 - 100,
    ) < 1e-9
  const drillAnswer = drillMetrics.breakEvenFe * 100
  const drillDifference = drillGuess === null ? 0 : Math.abs(drillAnswer - drillGuess)
  const drillVerdict = judgeDrillAnswer(drillDifference, DRILL_TOLERANCE_POINTS)
  const drillRisk = drillMetrics.betFraction.numerator
  const drillReward = drillMetrics.betFraction.denominator
  const drillTotalParts = drillRisk + drillReward
  // The percent is printed to a tenth; "=" is only true when nothing was rounded off.
  const drillAnswerIsRounded =
    Math.abs(drillMetrics.breakEvenFe * 1000 - Math.round(drillMetrics.breakEvenFe * 1000)) > 1e-7

  function nextDrillRound() {
    const nextOptions = quickDrillSizes.filter((size) => Math.abs(size - drillMultiple) > 1e-9)
    const nextBet = nextOptions[Math.floor(Math.random() * nextOptions.length)] ?? quickDrillSizes[0]

    setDrillMultiple(nextBet)
    setDrillGuess(null)
    drill.startNextRound()
  }

  function checkDrill() {
    if (drillGuess === null) {
      return
    }

    drill.check(drillVerdict === 'hit')
    // The answer field and the check button lock with the spot, and a browser drops the focus
    // of a control that gets disabled onto the page body: keep a keyboard user in place.
    nextDrillButtonRef.current?.focus()
  }

  return (
    <>
      <header className="hero-panel surface quick-hero">
        <div className="hero-copy">
          <p className="eyebrow">Быстрый калькулятор</p>
          <h1>Ставка за секунду: сколько фолдов нужно и какой колл ты даёшь.</h1>
          <p className="hero-text">
            Один сайзинг сразу отвечает на три вопроса: <span>breakeven FE</span>,
            какие <span>pot odds</span> получает колл и сколько{' '}
            <span>value на 1 bluff</span> можно держать на ривере. Бонус-мнемоника:
            <span> FE + MDF всегда дают 100%</span>.
          </p>
          <HeroActionChips
            ariaLabel="Быстрые переходы быстрого калькулятора"
            items={quickHeroActions}
          />
        </div>

        <div className="hero-focus">
          <p className="focus-label">Текущий сайзинг</p>
          <p className="focus-size">{formatBetLabel(betMultiple, displayMode)}</p>
          <p className="focus-subtitle">
            Ты рискуешь <strong>{formatBetLabel(betMultiple, displayMode)}</strong>, чтобы забрать{' '}
            <strong>1 банк</strong>.
          </p>
          <div className="focus-equation">
            <span>Мнемоника</span>
            <strong>
              {approxMark}риск {metrics.betFraction.numerator}, награда{' '}
              {metrics.betFraction.denominator}
            </strong>
            <p>
              FE {betIsRounded ? '≈' : '='} {metrics.feFraction.numerator}/
              {metrics.feFraction.denominator}, MDF {betIsRounded ? '≈' : '='}{' '}
              {metrics.mdfFraction.numerator}/{metrics.mdfFraction.denominator}
            </p>
            {betIsRounded ? (
              <p className="mnemonic-note">
                Ставка {formatBetLabel(betMultiple, 'percent')} округлена до{' '}
                {formatBetLabel(
                  metrics.betFraction.numerator / metrics.betFraction.denominator,
                  'fraction',
                )}
                .{displayMode === 'fraction' ? ' Точные цифры — в режиме процентов.' : ''}
              </p>
            ) : null}
          </div>
          <div className="focus-metrics">
            <div>
              <span>Фолдов нужно</span>
              <strong>{feText}</strong>
            </div>
            <div>
              <span>Value : bluff</span>
              <strong>{ratioText}</strong>
            </div>
            <div>
              <span>Защита MDF</span>
              <strong>{mdfText}</strong>
            </div>
          </div>
        </div>
      </header>

      <div className="content-grid">
        <section className="calculator surface jump-target" id="quick-calculator">
          <div className="section-head">
            <div>
              <p className="kicker">Калькулятор</p>
              <h2>Размер ставки</h2>
            </div>
            <EditableNumberField
              className="number-field bet-percent-field"
              inputMax={300}
              inputMin={1}
              integer
              label="Ставка, % банка"
              onValueChange={onBetPercentChange}
              sanitizeMax={300}
              sanitizeMin={1}
              step={1}
              value={cleanFloat(Math.round(betPercent * 100) / 100)}
            />
          </div>

          <p className="input-hint">
            В поле считаются целые проценты от 1 до 300. Кнопки ниже ставят точную долю банка:
            1/3 — это 33,33…%, а не 33%.
          </p>

          <div className="slider-block">
            <div className="slider-track-wrap">
              <input
                aria-label="Размер ставки, % банка"
                aria-valuetext={`${formatDecimal(betPercent)}% банка`}
                className="bet-slider"
                max={BET_SLIDER_MAX}
                min={BET_SLIDER_MIN}
                onChange={(event) =>
                  onBetPercentChange(Math.round(Number(event.target.value)))
                }
                step={1}
                type="range"
                value={betPercent}
              />
              <div className="slider-ticks" aria-hidden="true">
                {BET_SLIDER_TICKS.map((tick) => (
                  <span
                    className="slider-tick"
                    key={tick}
                    style={{ left: `${sliderPositionPercent(tick)}%` }}
                  />
                ))}
              </div>
            </div>
            <div className="slider-scale" aria-hidden="true">
              {BET_SLIDER_TICKS.map((tick) => (
                <span
                  className={
                    BET_SLIDER_MINOR_TICKS.includes(tick)
                      ? 'slider-scale-mark minor'
                      : 'slider-scale-mark'
                  }
                  key={tick}
                  style={{ left: `${sliderPositionPercent(tick)}%` }}
                >
                  {tick}%
                </span>
              ))}
            </div>
          </div>

          <div className="preset-grid">
            {quickPresetSizes.map((size) => {
              const isActive = Math.abs(size - betMultiple) < 1e-6

              return (
                <button
                  aria-pressed={isActive}
                  className={isActive ? 'preset active' : 'preset'}
                  key={size}
                  onClick={() => onBetPercentChange(size * 100)}
                  type="button"
                >
                  <span>{formatBetLabel(size, displayMode)}</span>
                  <small>
                    {formatMetricShare(calculateMetrics(size), 'fe', displayMode)} фолдов нужно
                  </small>
                </button>
              )
            })}
          </div>

          <div className="formula-strip">
            <div>
              <p className="strip-label">Формула чистого блефа</p>
              <p className="strip-value">FE = Ставка / (Банк + Ставка)</p>
            </div>
            <div>
              <p className="strip-label">Если банк принять за 1</p>
              <p className="strip-value">FE = B / (1 + B)</p>
            </div>
          </div>
        </section>

        <section className="summary-grid jump-target" id="quick-summary">
          <article className="result-card primary">
            <p className="card-label">Фолдов нужно для нуля</p>
            <h3>{feText}</h3>
            <p>
              Мнемоника{betIsRounded ? ' (приближённо)' : ''}: ставка должна проходить{' '}
              <strong>{metrics.feFraction.numerator}</strong>{' '}
              {pluralizeRu(metrics.feFraction.numerator, ['раз', 'раза', 'раз'])} из{' '}
              <strong>{metrics.feFraction.denominator}</strong>. Обратная сторона той же
              дроби: <strong>MDF {mdfText}</strong>.
            </p>
            <p className="card-footnote">
              MDF (minimum defense frequency) — минимальная доля диапазона, которую надо
              продолжать против ставки, чтобы чистый блеф не плюсовал автоматически.
            </p>
          </article>

          <article className="result-card">
            <p className="card-label">Колл и value:bluff</p>
            <h3>{ratioText}</h3>
            {betIsRounded ? (
              <p className="ratio-exact">
                точно {formatExactRatio(ratioAccuracy.exactValue)}, погрешность{' '}
                ~{formatDecimal(ratioAccuracy.errorPercent)}%
              </p>
            ) : null}
            <p>
              Значения совпадают, потому что обе задачи читают одну и ту же дробь:{' '}
              <strong>(банк + ставка) : ставка</strong>.
            </p>
            <p className="card-footnote">
              {betIsRounded ? 'Приближённо. ' : ''}Для колла это: доплатить{' '}
              <strong>{metrics.valueToBluff.denominator}</strong>,
              чтобы выиграть <strong>{metrics.valueToBluff.numerator}</strong>{' '}
              {pluralizeRu(metrics.valueToBluff.numerator, ['часть', 'части', 'частей'])}.
              Для river-баланса это: держать{' '}
              <strong>{metrics.valueToBluff.numerator} value</strong> на{' '}
              <strong>{metrics.valueToBluff.denominator} bluff</strong>.
            </p>
          </article>

          <article className="result-card">
            <p className="card-label">Блефов в ставке</p>
            <h3>{formatMetricShare(metrics, 'bluff', displayMode)}</h3>
            <p>
              Это доля блефов в беттинг-рейндже, а не процент фолдов, который нужен. На
              ривере эта же цифра равна <strong>equity без FE</strong>.
            </p>
          </article>
        </section>
      </div>

      <section className="surface lesson-card jump-target quick-drill-card" id="quick-drill">
        <div className="section-head compact">
          <div>
            <p className="kicker">Мини-дрилл</p>
            <h2>Угадай, сколько фолдов нужно этому сайзингу</h2>
          </div>
          <p className="table-note">
            Быстрая тренировка на one-liner-вопрос: видишь ставку и сразу пытаешься назвать
            breakeven FE без калькулятора.
          </p>
        </div>

        <div className="summary-grid compact-summary">
          <article className="result-card primary">
            <p className="card-label">Сайзинг в задаче</p>
            <h3>{formatBetLabel(drillMultiple, displayMode)}</h3>
            <p>Назови долю фолдов, которая нужна чистому блефу для нуля.</p>
          </article>
          <article className="result-card">
            <p className="card-label">Серия</p>
            <h3>{formatInteger(drill.streak)}</h3>
            <p>
              Спот засчитывается один раз, с первой проверки, если ответ попал примерно в 1,5
              п.п.
            </p>
          </article>
        </div>

        <form
          className="quick-drill-controls"
          onSubmit={(event) => {
            event.preventDefault()
            checkDrill()
          }}
        >
          <EditableNumberField
            className="number-field compact-field"
            disabled={drill.checked}
            inputMax={100}
            inputMin={0}
            label="Твой ответ, %"
            onValueChange={setDrillGuess}
            placeholder="впиши свой ответ"
            sanitizeMax={100}
            sanitizeMin={0}
            value={drillGuess}
          />

          <div className="quick-drill-actions">
            <button
              className="mode-chip active"
              disabled={drillGuess === null || drill.checked}
              type="submit"
            >
              Проверить
            </button>
            <button
              className="mode-chip"
              onClick={nextDrillRound}
              ref={nextDrillButtonRef}
              type="button"
            >
              Новый спот
            </button>
          </div>
        </form>

        <p className="igor-summary">
          Подсказка без спойлера: сначала переведи ставку в <strong>риск за награду</strong>, а
          потом прочитай FE как <strong>risk / (risk + reward)</strong>.
        </p>

        <div aria-atomic="true" aria-live="polite" className="quick-drill-live">
          {drill.checked && drillGuess !== null ? (
            <article
              className={
                drillVerdict === 'hit'
                  ? 'result-card quick-drill-result success'
                  : 'result-card quick-drill-result'
              }
            >
              <p className="card-label">{drillVerdictLabels[drillVerdict]}</p>
              <h3>{formatPercent(drillMetrics.breakEvenFe)}</h3>
              <p>
                Твой ответ: <strong>{formatDecimal(drillGuess)}%</strong>, ошибка около{' '}
                <strong>{formatDecimal(drillDifference)} п.п.</strong> Для этого сайзинга MDF
                будет <strong>{formatMetricShare(drillMetrics, 'mdf', displayMode)}</strong>.
              </p>
              <div className="quick-drill-solution" aria-label="Решение по алгоритму">
                <p className="card-label">Решение по алгоритму</p>
                <ol>
                  <li>
                    Сайзинг {formatBetLabel(drillMultiple, displayMode)} читаем как риск{' '}
                    <strong>{formatInteger(drillRisk)}</strong> за награду{' '}
                    <strong>{formatInteger(drillReward)}</strong>.
                  </li>
                  <li>
                    Складываем риск и награду:{' '}
                    <strong>
                      {formatInteger(drillRisk)} + {formatInteger(drillReward)} ={' '}
                      {formatInteger(drillTotalParts)}
                    </strong>
                    .
                  </li>
                  <li>
                    FE = risk / (risk + reward) ={' '}
                    <strong>
                      {formatInteger(drillRisk)} / {formatInteger(drillTotalParts)}{' '}
                      {drillAnswerIsRounded ? '≈' : '='} {formatPercent(drillMetrics.breakEvenFe)}
                    </strong>
                    .
                  </li>
                </ol>
              </div>
            </article>
          ) : null}
        </div>
      </section>

      <section className="lesson-grid jump-target" id="quick-memory">
        <article className="surface lesson-card warning-card">
          <p className="kicker">Не смешивай цифры</p>
          <h2>Один и тот же сайзинг одновременно говорит про фолды, колл и баланс.</h2>
          <div className="warning-points">
            <p>
              <strong>{feText}</strong> нужно, чтобы чистый блеф не
              терял деньги.
            </p>
            <p>
              <strong>{feText}</strong> + <strong>{mdfText}</strong>{' '}
              {displayMode === 'percent' && !percentSumExact ? '≈' : '='}{' '}
              <span>{displayMode === 'percent' ? '100%' : '1'}</span>. Помни одну
              цифру, вторая всегда дополняет её.
            </p>
            <p>
              <strong>{ratioText}</strong>{' '}
              читается и как шансы банка на колл, и как <span>value : bluff</span>.
            </p>
          </div>
        </article>

        <article className="surface lesson-card">
          <p className="kicker">Мнемоника</p>
          <h2>Приведи банк к 1 и считай через «риск за награду».</h2>
          <ul className="memory-list">
            <li>
              <strong>1/2 банка</strong>: риск 1, выигрыш 2, значит нужно{' '}
              <strong>1 / 3 фолдов</strong>.
            </li>
            <li>
              <strong>1 банк</strong>: риск 1, выигрыш 1, значит нужно <strong>1 / 2 фолдов</strong>.
            </li>
            <li>
              <strong>2 банка</strong>: риск 2, выигрыш 1, значит нужно{' '}
              <strong>2 / 3 фолдов</strong>.
            </li>
            <li>
              <strong>Общее правило для n/d банка</strong>:
              <span>
                {' '}
                FE = n/(n+d), MDF = d/(n+d), а bluff share = n/(d+2n).
              </span>
            </li>
            <li>
              <strong>Запоминай одной дробью</strong>:
              <span> 3:1, 2:1, 3:2 подходят и для колла, и для value:bluff.</span>
            </li>
          </ul>
        </article>
      </section>

      <section className="surface cheat-table jump-target" id="quick-cheatsheet">
        <div className="section-head compact">
          <div>
            <p className="kicker">Шпаргалка</p>
            <h2>Популярные сайзинги без калькулятора</h2>
          </div>
          <p className="table-note">
            Быстрая память для ривера: сколько фолдов нужно, какой колл ты даёшь и сколько
            блефов можно держать. Здесь же видно, как FE и MDF дополняют друг друга до 100%.
          </p>
        </div>

        <div className="table-wrap">
          <table>
            <caption>Шпаргалка по популярным сайзингам: фолды, баланс и защита.</caption>
            <thead>
              <tr>
                <th scope="col">Ставка</th>
                <th scope="col">Фолдов нужно</th>
                <th scope="col">Value : Bluff</th>
                <th scope="col">Блефов в ставке</th>
                <th scope="col">MDF</th>
              </tr>
            </thead>
            <tbody>
              {quickPresetSizes.map((size) => {
                const row = calculateMetrics(size)
                const isActive = Math.abs(size - betMultiple) < 1e-6

                return (
                  <tr className={isActive ? 'active-row' : undefined} key={size}>
                    <td>{formatBetLabel(size, displayMode)}</td>
                    <td>{formatMetricShare(row, 'fe', displayMode)}</td>
                    <td>{formatMetricRatio(row)}</td>
                    <td>{formatMetricShare(row, 'bluff', displayMode)}</td>
                    <td>{formatMetricShare(row, 'mdf', displayMode)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <p className="footnote">
          Сейчас выбрано <strong>{formatBetLabel(betMultiple, displayMode)}</strong>:
          <strong>
            {' '}
            {approxMark}
            {metrics.valueToBluff.numerator} value / {metrics.valueToBluff.denominator} bluff
          </strong>{' '}
          на ривере, а защищать против такого сайзинга нужно примерно{' '}
          <strong>{mdfText}</strong> диапазона.
        </p>
      </section>
    </>
  )
}
