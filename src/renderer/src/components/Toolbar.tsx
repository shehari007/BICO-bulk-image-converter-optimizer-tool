import { useCallback, useMemo } from 'react'
import { App as AntApp, Button, Dropdown, Progress, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import {
  AppstoreOutlined,
  BarChartOutlined,
  ControlOutlined,
  DesktopOutlined,
  DownOutlined,
  EyeOutlined,
  FileAddOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  MoonOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  SettingOutlined,
  StopOutlined,
  SunOutlined
} from '@ant-design/icons'
import { FORMATS } from '@shared/formats'
import { clamp } from '@shared/utils'
import type { ThemeMode } from '@shared/types'
import {
  cancelConversion,
  pickAndAddFiles,
  pickAndAddFolder,
  startConversion,
  togglePause
} from '../actions'
import { savePrefs } from '../store/bridge'
import { useAppStore } from '../store/useAppStore'
import type { PanelId } from '../store/useAppStore'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { useLocale, useT } from '../i18n'
import type { TranslationKey } from '../i18n'
import { Glyph } from './Glyph'
import type { GlyphTone } from './Glyph'
// Vite fingerprints and copies this, so the packaged renderer ships the real
// mark rather than a stand in icon that looks like every other Ant glyph.
import logoUrl from '../../../../resources/icon.png'

interface PanelAction {
  id: Exclude<PanelId, null>
  labelKey: TranslationKey
  icon: React.JSX.Element
  tone: GlyphTone
}

/**
 * The two secondary surfaces that earn a permanent button.
 *
 * Everything else moved behind the settings menu. A row of seven unlabelled
 * icons is not a navigation bar, it is a puzzle: nothing says what any of them
 * does until you hover, and they compete with the actions that matter. These
 * two stay because they answer questions people ask constantly, namely what
 * will this look like and how much have I saved.
 */
const QUICK_ACTIONS: PanelAction[] = [
  { id: 'preview', labelKey: 'toolbar.panel.preview', icon: <EyeOutlined />, tone: 'cyan' },
  { id: 'stats', labelKey: 'toolbar.panel.stats', icon: <BarChartOutlined />, tone: 'slate' }
]

/** Everything reachable from the settings menu, in the order it is shown. */
const MENU_ACTIONS: PanelAction[] = [
  { id: 'presets', labelKey: 'toolbar.panel.presets', icon: <AppstoreOutlined />, tone: 'violet' },
  { id: 'watch', labelKey: 'toolbar.panel.watch', icon: <FolderOpenOutlined />, tone: 'teal' },
  { id: 'history', labelKey: 'toolbar.panel.history', icon: <HistoryOutlined />, tone: 'orange' },
  {
    id: 'diagnostics',
    labelKey: 'toolbar.panel.preferences',
    icon: <SettingOutlined />,
    tone: 'slate'
  },
  { id: 'about', labelKey: 'toolbar.panel.about', icon: <InfoCircleOutlined />, tone: 'slate' }
]

const THEME_CYCLE: ThemeMode[] = ['dark', 'light', 'system']

const THEME_META: Record<
  ThemeMode,
  { labelKey: TranslationKey; icon: React.JSX.Element; tone: GlyphTone }
> = {
  dark: { labelKey: 'toolbar.theme.dark', icon: <MoonOutlined />, tone: 'violet' },
  light: { labelKey: 'toolbar.theme.light', icon: <SunOutlined />, tone: 'slate' },
  system: { labelKey: 'toolbar.theme.system', icon: <DesktopOutlined />, tone: 'slate' }
}

/** Icon size inside the toolbar buttons. */
const TOOL_ICON: React.CSSProperties = { fontSize: 15 }

/**
 * The command surface for the whole window.
 *
 * Everything here routes through the actions module rather than talking to the
 * bridge directly, so the menu bar, the command palette and this bar can never
 * drift apart on what an intent actually does.
 */
export function Toolbar(): React.JSX.Element {
  const { isCompact, isTiny } = useBreakpoint()
  const { modal } = AntApp.useApp()
  const t = useT()
  const { direction, n } = useLocale()

  const sidebarOpen = useAppStore((state) => state.sidebarOpen)
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen)
  const setPanel = useAppStore((state) => state.setPanel)
  const version = useAppStore((state) => state.system?.app.version ?? '')
  const theme = useAppStore((state) => state.prefs.theme)
  const confirmBeforeRun = useAppStore((state) => state.prefs.confirmBeforeRun)
  const queueCount = useAppStore((state) => state.items.length)
  const format = useAppStore((state) => state.settings.format)
  const runState = useAppStore((state) => state.progress?.state ?? 'idle')
  const percent = useAppStore((state) => state.progress?.percent ?? 0)

  const running = runState === 'running' || runState === 'paused' || runState === 'finishing'
  const paused = runState === 'paused'
  const themeMeta = THEME_META[theme]
  const themeLabel = t(themeMeta.labelKey)
  const sidebarLabel = t(sidebarOpen ? 'toolbar.sidebar.hide' : 'toolbar.sidebar.show')

  const cycleTheme = useCallback(() => {
    const index = THEME_CYCLE.indexOf(theme)
    const next = THEME_CYCLE[(index + 1) % THEME_CYCLE.length] ?? 'dark'
    savePrefs({ theme: next })
  }, [theme])

  /**
   * The confirmation exists because a run writes files. Once the user has
   * turned the preference off the intent fires straight through, which is why
   * both paths call the same action rather than duplicating the validation.
   */
  const requestStart = useCallback(() => {
    if (!confirmBeforeRun || queueCount === 0) {
      void startConversion()
      return
    }

    const single = queueCount === 1
    const content =
      format === 'original'
        ? t(single ? 'toolbar.confirm.oneOriginal' : 'toolbar.confirm.manyOriginal', {
            count: n(queueCount)
          })
        : t(single ? 'toolbar.confirm.one' : 'toolbar.confirm.many', {
            count: n(queueCount),
            format: FORMATS[format].label
          })

    modal.confirm({
      title: t('toolbar.confirm.title'),
      content,
      icon: <Glyph icon={<PlayCircleOutlined />} tone="slate" size="md" />,
      okText: t('toolbar.confirm.ok'),
      cancelText: t('toolbar.confirm.cancel'),
      onOk: () => startConversion()
    })
  }, [confirmBeforeRun, format, modal, n, queueCount, t])

  /**
   * The settings menu.
   *
   * On a narrow window the two quick actions fold in here as well, so the bar
   * never has to drop a target it simply cannot show.
   */
  const menuItems = useMemo<MenuProps['items']>(() => {
    const quick = isTiny
      ? [
          ...QUICK_ACTIONS.map((action) => ({
            key: action.id,
            label: t(action.labelKey),
            icon: <Glyph bare icon={action.icon} tone={action.tone} size="sm" />
          })),
          { type: 'divider' as const }
        ]
      : []

    return [
      ...quick,
      ...MENU_ACTIONS.map((action) => ({
        key: action.id,
        label: t(action.labelKey),
        icon: <Glyph bare icon={action.icon} tone={action.tone} size="sm" />
      })),
      { type: 'divider' as const },
      {
        key: 'theme',
        label: t('toolbar.theme.cycle', { theme: themeLabel }),
        icon: <Glyph bare icon={themeMeta.icon} tone={themeMeta.tone} size="sm" />
      }
    ]
  }, [isTiny, t, themeLabel, themeMeta])

  const onMenuClick: NonNullable<MenuProps['onClick']> = ({ key }) => {
    if (key === 'theme') {
      cycleTheme()
      return
    }
    const action = [...QUICK_ACTIONS, ...MENU_ACTIONS].find((candidate) => candidate.id === key)
    if (action) setPanel(action.id)
  }

  const startControls = running ? (
    <>
      <Button
        icon={
          paused ? (
            <PlayCircleOutlined style={TOOL_ICON} />
          ) : (
            <PauseCircleOutlined style={TOOL_ICON} />
          )
        }
        aria-label={t(paused ? 'toolbar.resume' : 'toolbar.pause')}
        title={t(paused ? 'toolbar.resume.tooltip' : 'toolbar.pause.tooltip')}
        disabled={runState === 'finishing'}
        onClick={() => void togglePause()}
      >
        {isTiny ? null : t(paused ? 'toolbar.resume' : 'toolbar.pause')}
      </Button>
      <Button
        danger
        icon={<StopOutlined style={TOOL_ICON} />}
        aria-label={t('toolbar.cancel')}
        title={t('toolbar.cancel.tooltip')}
        onClick={() => void cancelConversion()}
      >
        {isTiny ? null : t('toolbar.cancel')}
      </Button>
    </>
  ) : (
    <Button
      type="primary"
      icon={<PlayCircleOutlined style={TOOL_ICON} />}
      aria-label={t('toolbar.start')}
      title={t('toolbar.start.tooltip')}
      onClick={requestStart}
    >
      {isTiny ? null : t('toolbar.start')}
    </Button>
  )

  /*
   * One bar, three groups, read in the order work happens: bring images in on
   * the start side, look at them in the middle of the window, then commit on
   * the end side where the primary action has a fixed home that no label
   * length can push around. On macOS this bar is also the title bar.
   */
  return (
    <header className="bico-titlebar">
      <div className="bico-brand">
        <img src={logoUrl} alt={t('toolbar.logoAlt')} width={20} height={20} />
        {!isTiny && <span className="bico-brand-name">{t('app.name')}</span>}
        {!isCompact && version && (
          <span className="bico-brand-version">{t('toolbar.version', { version })}</span>
        )}
      </div>

      <span className="bico-titlebar-divider" aria-hidden="true" />

      <nav className="bico-titlebar-group" aria-label={t('toolbar.actions.aria')}>
        <Button
          type="text"
          icon={<FileAddOutlined style={TOOL_ICON} />}
          aria-label={t('toolbar.addImages')}
          title={t('toolbar.addImages.tooltip')}
          onClick={() => void pickAndAddFiles()}
        >
          {isCompact ? null : t('toolbar.addImages')}
        </Button>

        <Button
          type="text"
          icon={<FolderAddOutlined style={TOOL_ICON} />}
          aria-label={t('toolbar.addFolder')}
          title={t('toolbar.addFolder.tooltip')}
          onClick={() => void pickAndAddFolder()}
        >
          {isCompact ? null : t('toolbar.addFolder')}
        </Button>
      </nav>

      <span className="bico-titlebar-spacer" />

      <div className="bico-titlebar-group">
        {!isTiny &&
          QUICK_ACTIONS.map((action) => {
            const label = t(action.labelKey)
            return (
              <Tooltip key={action.id} title={isCompact ? label : undefined}>
                <Button
                  type="text"
                  aria-label={label}
                  icon={<Glyph bare icon={action.icon} tone={action.tone} size="sm" />}
                  onClick={() => setPanel(action.id)}
                >
                  {isCompact ? null : label}
                </Button>
              </Tooltip>
            )
          })}

        <Dropdown
          trigger={['click']}
          // The menu hangs off the end of the bar, and which physical corner
          // that is depends on the reading direction.
          placement={direction === 'rtl' ? 'bottomLeft' : 'bottomRight'}
          menu={{ items: menuItems, onClick: onMenuClick }}
        >
          <Button
            type="text"
            aria-label={t('toolbar.settings')}
            title={t('toolbar.settings.tooltip')}
            icon={<SettingOutlined style={TOOL_ICON} />}
          >
            {isCompact ? null : t('toolbar.settings')}
            {isCompact ? null : <DownOutlined style={{ fontSize: 10, opacity: 0.6 }} />}
          </Button>
        </Dropdown>

        <Tooltip title={sidebarLabel}>
          <Button
            type="text"
            className={sidebarOpen ? 'is-active' : undefined}
            aria-label={sidebarLabel}
            aria-pressed={sidebarOpen}
            icon={<ControlOutlined style={TOOL_ICON} />}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          />
        </Tooltip>

        <span className="bico-titlebar-divider" aria-hidden="true" />

        {startControls}
      </div>

      {running && (
        <div
          className="bico-titlebar-progress"
          role="progressbar"
          aria-label={t('toolbar.progress.aria', { percent: n(Math.round(percent)) })}
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <Progress
            percent={clamp(percent, 0, 100)}
            showInfo={false}
            size={{ height: 2 }}
            strokeLinecap="butt"
            railColor="transparent"
            status={paused ? 'normal' : 'active'}
          />
        </div>
      )}
    </header>
  )
}
