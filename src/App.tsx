import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import './App.css'
import { getPresetRangeCells, type CardCode } from './lib/combinatorics'
import { CombinatoricsMode } from './modes/CombinatoricsMode'
import { IgorMode } from './modes/IgorMode'
import { QuickMode } from './modes/QuickMode'
import type { DisplayMode } from './lib/pokerMath'

type AppMode = 'quick' | 'combinatorics' | 'igor'

const VISIBLE_MODES: AppMode[] = ['quick', 'combinatorics', 'igor']

const MODE_TITLES: Record<AppMode, string> = {
  combinatorics: 'Комбинаторика',
  igor: 'Режим Игоря',
  quick: 'Формулы шансов',
}

function App() {
  const [appMode, setAppMode] = useState<AppMode>('quick')
  const [betPercent, setBetPercent] = useState(50)
  const [displayMode, setDisplayMode] = useState<DisplayMode>('percent')
  // The range and the board are kept here, not in the Combinatorics panel, which unmounts
  // whenever another tab is open.
  const [comboCells, setComboCells] = useState<Set<string>>(
    () => new Set(getPresetRangeCells('broadways')),
  )
  const [comboBoard, setComboBoard] = useState<Array<CardCode | ''>>(['', '', '', '', ''])
  const tabRefs = useRef<Record<AppMode, HTMLButtonElement | null>>({
    combinatorics: null,
    igor: null,
    quick: null,
  })

  useEffect(() => {
    document.title = `${MODE_TITLES[appMode]} — Poker Math`
  }, [appMode])

  function handleModeTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentMode: AppMode) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return
    }

    event.preventDefault()
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const currentIndex = VISIBLE_MODES.indexOf(currentMode)
    const nextIndex = (currentIndex + direction + VISIBLE_MODES.length) % VISIBLE_MODES.length
    const nextMode = VISIBLE_MODES[nextIndex]
    setAppMode(nextMode)
    tabRefs.current[nextMode]?.focus()
  }

  return (
    <div className="app-shell">
      <div className="app-toolbar">
        <div className="mode-switch surface" role="tablist" aria-label="App mode">
          <button
            aria-controls="quick-panel"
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
            aria-controls="combinatorics-panel"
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
            aria-controls="igor-panel"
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
          <div className="global-display surface" role="group" aria-label="Global display mode">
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
    </div>
  )
}

export default App
