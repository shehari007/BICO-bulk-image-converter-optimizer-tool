import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { App as AntApp, Drawer, Typography } from 'antd'
import { InboxOutlined } from '@ant-design/icons'
import { Toolbar } from './components/Toolbar'
import { StatsStrip } from './components/StatsStrip'
import { QueueView } from './components/QueueView'
import { StatusBar } from './components/StatusBar'
import { SettingsSidebar } from './components/SettingsSidebar'
import { connectBridge, importPaths } from './store/bridge'
import { useAppStore } from './store/useAppStore'
import { useBreakpoint } from './hooks/useBreakpoint'
import { useMenuCommands } from './hooks/useMenuCommands'
import { RELEASE_VERSION } from '@shared/highlights'
import { startGpuRuntime, stopGpuRuntime } from './gpu'
import { useLocale, useT } from './i18n'

const { Text, Title } = Typography

/*
 * Every panel, dialog and the command palette is loaded on first use.
 *
 * None of them is on screen at startup, yet together they were a third of the
 * code Chromium had to parse before the window could paint. Split out, each
 * arrives from disk in a few milliseconds the first time it is opened, which
 * is well inside the opening animation.
 */
const AboutPanel = lazy(() =>
  import('./components/panels/AboutPanel').then((m) => ({ default: m.AboutPanel }))
)
const DiagnosticsPanel = lazy(() =>
  import('./components/panels/DiagnosticsPanel').then((m) => ({ default: m.DiagnosticsPanel }))
)
const HistoryPanel = lazy(() =>
  import('./components/panels/HistoryPanel').then((m) => ({ default: m.HistoryPanel }))
)
const PresetsPanel = lazy(() =>
  import('./components/panels/PresetsPanel').then((m) => ({ default: m.PresetsPanel }))
)
const PreviewPanel = lazy(() =>
  import('./components/panels/PreviewPanel').then((m) => ({ default: m.PreviewPanel }))
)
const StatsPanel = lazy(() =>
  import('./components/panels/StatsPanel').then((m) => ({ default: m.StatsPanel }))
)
const WatchPanel = lazy(() =>
  import('./components/panels/WatchPanel').then((m) => ({ default: m.WatchPanel }))
)
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
)
const SummaryModal = lazy(() =>
  import('./components/SummaryModal').then((m) => ({ default: m.SummaryModal }))
)
const WelcomeScreen = lazy(() =>
  import('./components/WelcomeScreen').then((m) => ({ default: m.WelcomeScreen }))
)

/**
 * Mounts its child the first time `open` is true and keeps it mounted after.
 *
 * Unmounting on close would cut the exit animation short and throw away state
 * such as a scrolled position, so a panel that has been opened once stays.
 */
function OnFirstOpen(props: {
  open: boolean
  children: React.ReactNode
}): React.JSX.Element | null {
  const [opened, setOpened] = useState(props.open)
  if (props.open && !opened) setOpened(true)
  return opened ? <Suspense fallback={null}>{props.children}</Suspense> : null
}

/**
 * The application shell.
 *
 * Layout is a plain flex column rather than Ant's Layout component, because the
 * sidebar has to move between a docked column and an overlay drawer as the
 * window narrows and that is far easier to express directly.
 */
export function App(): React.JSX.Element {
  const { isNarrow } = useBreakpoint()
  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen)
  const openPanel = useAppStore((state) => state.openPanel)
  const setPanel = useAppStore((state) => state.setPanel)
  const sidebarWidth = useAppStore((state) => state.prefs.sidebarWidth)

  const { message } = AntApp.useApp()
  const t = useT()
  const { direction, n } = useLocale()
  const [dragging, setDragging] = useState(false)
  // Drag events fire for every child element, so a counter is the only reliable
  // way to know when the pointer has genuinely left the window.
  const dragDepth = useRef(0)

  useEffect(() => {
    const dispose = connectBridge()
    void startGpuRuntime()
      .then((status) => useAppStore.getState().setGpu(status))
      .catch(() => undefined)

    return () => {
      dispose()
      void stopGpuRuntime()
    }
  }, [])

  useEffect(() => {
    if (isNarrow) setSidebarOpen(false)
  }, [isNarrow, setSidebarOpen])

  useMenuCommands()

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      dragDepth.current = 0
      setDragging(false)

      const files = Array.from(event.dataTransfer.files)
      if (files.length === 0) return

      // File.path was removed in Electron 32, so the real paths come back
      // through a preload helper rather than off the File objects.
      const paths = window.bicoDrop.pathsFor(files)
      if (paths.length === 0) {
        void message.warning(t('shell.import.unreadable'))
        return
      }

      void importPaths(paths).then((count) => {
        if (count === 0) void message.info(t('shell.import.dropEmpty'))
        else {
          void message.success(
            t(count === 1 ? 'shell.import.added.one' : 'shell.import.added.many', {
              count: n(count)
            })
          )
        }
      })
    },
    [message, t, n]
  )

  const handleDragEnter = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return
    dragDepth.current += 1
    setDragging(true)
  }, [])

  const handleDragLeave = useCallback(() => {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }, [])

  const closePanel = useCallback(() => setPanel(null), [setPanel])

  /**
   * The welcome screen waits for preferences to load.
   *
   * Preferences arrive from disk a moment after the first paint, so showing
   * it before they land would flash it at somebody who dismissed it months
   * ago. Comparing against the release version rather than a boolean also
   * brings it back exactly once after an upgrade.
   */
  const prefsLoaded = useAppStore((state) => state.prefsLoaded)
  const welcomeSeen = useAppStore((state) => state.prefs.welcomeSeenVersion)
  const [welcomeDismissed, setWelcomeDismissed] = useState(false)
  const showWelcome = prefsLoaded && !welcomeDismissed && welcomeSeen !== RELEASE_VERSION

  const sidebar = <SettingsSidebar />

  return (
    <div
      className="bico-shell"
      onDrop={handleDrop}
      onDragOver={(event) => event.preventDefault()}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
    >
      <Toolbar />

      {/*
        The queue is the document and the inspector sits beside it on the inline
        end, the way an image editor or a design tool lays out its properties:
        the eye lands on the work first and moves to the controls second.
      */}
      <div className="bico-body">
        <main className="bico-main">
          <div className="bico-content">
            <StatsStrip />
            <QueueView />
          </div>
        </main>

        {!isNarrow && sidebarOpen && (
          <aside
            className="bico-sidebar"
            style={{ width: sidebarWidth }}
            aria-label={t('shell.settings.title')}
          >
            {sidebar}
          </aside>
        )}
      </div>

      <StatusBar />

      <Drawer
        open={isNarrow && sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        // The drawer stands in for the docked inspector, which sits on the
        // inline end of the window. antd only flips a drawer's own styling for a
        // right to left language, never the placement it was given.
        placement={direction === 'rtl' ? 'left' : 'right'}
        size={Math.min(sidebarWidth + 20, window.innerWidth - 40)}
        title={t('shell.settings.title')}
        styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}
      >
        {sidebar}
      </Drawer>

      {dragging && (
        <div className="bico-drop-overlay">
          <div style={{ textAlign: 'center' }}>
            <InboxOutlined style={{ fontSize: 56, color: 'var(--bico-accent)' }} />
            <Title level={4} style={{ marginTop: 12, marginBottom: 4 }}>
              {t('shell.drop.title')}
            </Title>
            <Text type="secondary">{t('shell.drop.body')}</Text>
          </div>
        </div>
      )}

      <OnFirstOpen open={openPanel === 'about'}>
        <AboutPanel open={openPanel === 'about'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'diagnostics'}>
        <DiagnosticsPanel open={openPanel === 'diagnostics'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'history'}>
        <HistoryPanel open={openPanel === 'history'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'presets'}>
        <PresetsPanel open={openPanel === 'presets'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'preview'}>
        <PreviewPanel open={openPanel === 'preview'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'stats'}>
        <StatsPanel open={openPanel === 'stats'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'watch'}>
        <WatchPanel open={openPanel === 'watch'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'palette'}>
        <CommandPalette open={openPanel === 'palette'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={openPanel === 'summary'}>
        <SummaryModal open={openPanel === 'summary'} onClose={closePanel} />
      </OnFirstOpen>
      <OnFirstOpen open={showWelcome}>
        <WelcomeScreen open={showWelcome} onClose={() => setWelcomeDismissed(true)} />
      </OnFirstOpen>
    </div>
  )
}
