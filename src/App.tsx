import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from 'react'
import './App.css'
import {
  getCardOptions,
  getPresetRangeCells,
  getRangeGrid,
  type CardCode,
} from './lib/combinatorics'
import { isNumberInRange, isOneOf, useLocalStorageState } from './lib/storage'
import { CombinatoricsMode } from './modes/CombinatoricsMode'
import { IgorMode } from './modes/IgorMode'
import { QuickMode } from './modes/QuickMode'
import type { DisplayMode } from './lib/pokerMath'

type AppMode = 'quick' | 'combinatorics' | 'igor'
type BoardSlots = Array<CardCode | ''>

const VISIBLE_MODES: AppMode[] = ['quick', 'combinatorics', 'igor']
const DISPLAY_MODES: DisplayMode[] = ['percent', 'fraction']

// The same limits as the Quick bet field and slider.
const STORED_BET_PERCENT = isNumberInRange(1, 300)

const RANGE_CELL_LABELS = new Set(getRangeGrid().flat().map((cell) => cell.label))
const CARD_CODES = new Set<string>(getCardOptions())

/** A saved range: known class labels only, each once. Anything else is a stale or edited value. */
function isStoredRangeCells(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((label) => typeof label === 'string' && RANGE_CELL_LABELS.has(label)) &&
    new Set(value).size === value.length
  )
}

/** A saved board: five slots, each empty or a real card, no card twice. */
function isStoredBoard(value: unknown): value is BoardSlots {
  if (!Array.isArray(value) || value.length !== 5) {
    return false
  }

  if (!value.every((slot) => slot === '' || (typeof slot === 'string' && CARD_CODES.has(slot)))) {
    return false
  }

  const cards = value.filter((slot) => slot !== '')

  return new Set(cards).size === cards.length
}

const MODE_TITLES: Record<AppMode, string> = {
  combinatorics: 'Комбинаторика',
  igor: 'Режим Игоря',
  quick: 'Формулы шансов',
}

function App() {
  // Everything the user sets survives a reload (Igor's inputs always did). Each value is
  // checked when it is read back; a stale or hand-edited one falls back to the default.
  const [appMode, setAppMode] = useLocalStorageState<AppMode>(
    'pokermath.app.mode',
    'quick',
    isOneOf(VISIBLE_MODES),
  )
  const [betPercent, setBetPercent] = useLocalStorageState(
    'pokermath.quick.bet',
    50,
    STORED_BET_PERCENT,
  )
  const [displayMode, setDisplayMode] = useLocalStorageState<DisplayMode>(
    'pokermath.app.display',
    'percent',
    isOneOf(DISPLAY_MODES),
  )
  // The range and the board are kept here, not in the Combinatorics panel, which unmounts
  // whenever another tab is open.
  const [comboCellList, setComboCellList] = useLocalStorageState<string[]>(
    'pokermath.combinatorics.cells',
    () => getPresetRangeCells('broadways'),
    isStoredRangeCells,
  )
  const [comboBoard, setComboBoard] = useLocalStorageState<BoardSlots>(
    'pokermath.combinatorics.board',
    () => ['', '', '', '', ''],
    isStoredBoard,
  )
  const comboCells = useMemo(() => new Set(comboCellList), [comboCellList])
  const setComboCells = useCallback<Dispatch<SetStateAction<Set<string>>>>(
    (action) => {
      setComboCellList((current) =>
        Array.from(typeof action === 'function' ? action(new Set(current)) : action),
      )
    },
    [setComboCellList],
  )
  const tabRefs = useRef<Record<AppMode, HTMLButtonElement | null>>({
    combinatorics: null,
    igor: null,
    quick: null,
  })

  useEffect(() => {
    document.title = `${MODE_TITLES[appMode]} — Poker Math`
  }, [appMode])

  function handleModeTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentMode: AppMode) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      return
    }

    event.preventDefault()
    const currentIndex = VISIBLE_MODES.indexOf(currentMode)
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? VISIBLE_MODES.length - 1
          : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + VISIBLE_MODES.length) %
            VISIBLE_MODES.length
    const nextMode = VISIBLE_MODES[nextIndex]
    setAppMode(nextMode)
    tabRefs.current[nextMode]?.focus()
  }

  return (
    <div className="app-shell">
      <div className="app-toolbar">
        <div className="mode-switch surface" role="tablist" aria-label="Режим приложения">
          <button
            aria-controls={appMode === 'quick' ? 'quick-panel' : undefined}
            aria-selected={appMode === 'quick'}
            className={appMode === 'quick' ? 'mode-switch-item active' : 'mode-switch-item'}
            id="quick-tab"
            onClick={() => setAppMode('quick')}
            onKeyDown={(event) => handleModeTabKeyDown(event, 'quick')}
            ref={(node) => {
              tabRefs.current.quick = node
            }}
            role="tab"
            tabIndex={appMode === 'quick' ? 0 : -1}
            type="button"
          >
            Формулы шансов
          </button>
          <button
            aria-controls={appMode === 'combinatorics' ? 'combinatorics-panel' : undefined}
            aria-selected={appMode === 'combinatorics'}
            className={
              appMode === 'combinatorics' ? 'mode-switch-item active' : 'mode-switch-item'
            }
            id="combinatorics-tab"
            onClick={() => setAppMode('combinatorics')}
            onKeyDown={(event) => handleModeTabKeyDown(event, 'combinatorics')}
            ref={(node) => {
              tabRefs.current.combinatorics = node
            }}
            role="tab"
            tabIndex={appMode === 'combinatorics' ? 0 : -1}
            type="button"
          >
            Комбинаторика
          </button>
          <button
            aria-controls={appMode === 'igor' ? 'igor-panel' : undefined}
            aria-selected={appMode === 'igor'}
            className={appMode === 'igor' ? 'mode-switch-item active' : 'mode-switch-item'}
            id="igor-tab"
            onClick={() => setAppMode('igor')}
            onKeyDown={(event) => handleModeTabKeyDown(event, 'igor')}
            ref={(node) => {
              tabRefs.current.igor = node
            }}
            role="tab"
            tabIndex={appMode === 'igor' ? 0 : -1}
            type="button"
          >
            Режим Игоря
          </button>
        </div>

        <div className="toolbar-right">
          <div className="global-display surface" role="group" aria-label="Показ чисел">
            <span className="global-display-label">Показ</span>
            <div className="global-display-toggle">
              <button
                aria-pressed={displayMode === 'percent'}
                className={
                  displayMode === 'percent' ? 'global-display-item active' : 'global-display-item'
                }
                onClick={() => setDisplayMode('percent')}
                type="button"
              >
                Проценты
              </button>
              <button
                aria-pressed={displayMode === 'fraction'}
                className={
                  displayMode === 'fraction' ? 'global-display-item active' : 'global-display-item'
                }
                onClick={() => setDisplayMode('fraction')}
                type="button"
              >
                Дроби
              </button>
            </div>
          </div>
          {displayMode === 'fraction' ? (
            <p className="fraction-legend">
              ≈ — ближайшая простая дробь, а не точное значение. Точные цифры показывает режим
              «Проценты».
            </p>
          ) : null}
        </div>
      </div>

      <main>
        {appMode === 'quick' ? (
          <section aria-labelledby="quick-tab" id="quick-panel" role="tabpanel" tabIndex={0}>
            <QuickMode
              betPercent={betPercent}
              displayMode={displayMode}
              onBetPercentChange={setBetPercent}
            />
          </section>
        ) : appMode === 'combinatorics' ? (
          <section
            aria-labelledby="combinatorics-tab"
            id="combinatorics-panel"
            role="tabpanel"
            tabIndex={0}
          >
            <CombinatoricsMode
              displayMode={displayMode}
              workspace={{
                boardCards: comboBoard,
                onBoardCardsChange: setComboBoard,
                onSelectedCellsChange: setComboCells,
                selectedCells: comboCells,
              }}
            />
          </section>
        ) : (
          <section aria-labelledby="igor-tab" id="igor-panel" role="tabpanel" tabIndex={0}>
            <IgorMode displayMode={displayMode} />
          </section>
        )}
      </main>
    </div>
  )
}

export default App
