import { create } from 'zustand'
import {
  DEFAULT_PREFERENCES,
  DEFAULT_SETTINGS,
  DEFAULT_WATCH,
  THUMBNAIL_SIZE
} from '@shared/defaults'
import { BUILTIN_PRESETS, DEFAULT_PRESET_ID } from '@shared/presets'
import { cloneDeep, deepMerge } from '@shared/utils'
import type {
  AppPreferences,
  ConversionSettings,
  DeepPartial,
  GpuStatus,
  JobOutput,
  JobUpdate,
  Preset,
  ProbeResult,
  RunProgress,
  RunSummary,
  SourceFile,
  SystemInfo,
  WatchConfig,
  WatchStatus
} from '@shared/types'

/** One row in the queue: the imported file plus everything learned about it. */
export interface QueueItem {
  file: SourceFile
  thumbnail: string | null
  probe: ProbeResult | null
  /**
   * True once the header has been read, whether or not that worked. A null
   * probe alone cannot tell a file still waiting from one that is unreadable.
   */
  inspected: boolean
  state: JobUpdate['state']
  backend: JobUpdate['backend'] | null
  device: string
  outputSize: number
  durationMs: number
  /** Every file the run wrote for this source, so a row can reveal its result. */
  outputs: JobOutput[]
  error: string | null
}

/** What the inspection pass learned about one file. */
export interface Inspection {
  thumbnail: string | null
  probe: ProbeResult | null
}

export type PanelId =
  | 'about'
  | 'diagnostics'
  | 'history'
  | 'presets'
  | 'preview'
  | 'watch'
  | 'palette'
  | 'summary'
  | 'stats'
  | null

interface AppState {
  /* Queue */
  items: QueueItem[]
  selectedId: string | null

  /* Settings and presets */
  settings: ConversionSettings
  presets: Preset[]
  activePresetId: string
  /** True once the user changes anything after applying a preset. */
  presetDirty: boolean

  /* Preferences */
  prefs: AppPreferences
  /**
   * True once preferences have been read from disk.
   *
   * Anything that decides whether to show itself based on a stored preference
   * has to wait for this, or it briefly renders against the defaults.
   */
  prefsLoaded: boolean

  /* Run state */
  progress: RunProgress | null
  summary: RunSummary | null

  /* Environment */
  gpu: GpuStatus | null
  system: SystemInfo | null

  /* Watch folder */
  watchConfig: WatchConfig
  watchStatus: WatchStatus | null

  /* UI */
  openPanel: PanelId
  sidebarOpen: boolean

  /* Actions */
  addFiles(files: SourceFile[]): void
  removeItems(ids: string[]): void
  clearQueue(): void
  select(id: string | null): void
  /**
   * Folds a batch of thumbnails, probes and job updates into the queue in one
   * pass. See the flush in store/bridge.ts for why these never arrive singly.
   */
  applyBatch(
    inspections: ReadonlyMap<string, Inspection>,
    jobs: ReadonlyMap<string, JobUpdate>
  ): void
  /** Returns the given rows, or every row when none are named, to queued. */
  resetJobStates(ids?: readonly string[]): void

  patchSettings(patch: DeepPartial<ConversionSettings>): void
  replaceSettings(settings: ConversionSettings): void
  applyPreset(preset: Preset): void
  setPresets(presets: Preset[]): void

  setPrefs(prefs: AppPreferences): void
  patchPrefs(patch: Partial<AppPreferences>): void

  setProgress(progress: RunProgress | null): void
  setSummary(summary: RunSummary | null): void

  setGpu(status: GpuStatus | null): void
  setSystem(info: SystemInfo | null): void

  patchWatchConfig(patch: Partial<WatchConfig>): void
  setWatchStatus(status: WatchStatus | null): void

  setPanel(panel: PanelId): void
  setSidebarOpen(open: boolean): void
}

const initialPreset = BUILTIN_PRESETS.find((preset) => preset.id === DEFAULT_PRESET_ID)

/**
 * Every piece of shared UI state lives here.
 *
 * A single flat store rather than a tree of contexts, because almost every panel
 * reads the settings object and React context would rerender all of them on any
 * change. zustand lets each component subscribe to the exact slice it needs.
 */
export const useAppStore = create<AppState>((set) => ({
  items: [],
  selectedId: null,

  settings: initialPreset
    ? deepMerge(cloneDeep(DEFAULT_SETTINGS), initialPreset.settings)
    : cloneDeep(DEFAULT_SETTINGS),
  presets: BUILTIN_PRESETS,
  activePresetId: DEFAULT_PRESET_ID,
  presetDirty: false,

  prefs: DEFAULT_PREFERENCES,
  prefsLoaded: false,

  progress: null,
  summary: null,

  gpu: null,
  system: null,

  watchConfig: DEFAULT_WATCH,
  watchStatus: null,

  openPanel: null,
  sidebarOpen: true,

  addFiles: (files) =>
    set((state) => {
      const known = new Set(state.items.map((item) => item.file.id))
      const fresh = files
        .filter((file) => !known.has(file.id))
        .map<QueueItem>((file) => ({
          file,
          thumbnail: null,
          probe: null,
          inspected: false,
          state: 'queued',
          backend: null,
          device: '',
          outputSize: 0,
          durationMs: 0,
          outputs: [],
          error: null
        }))

      if (fresh.length === 0) return state

      const items = [...state.items, ...fresh]
      return {
        items,
        // Selecting the first import gives the preview panel something to show
        // without the user having to click a row first.
        selectedId: state.selectedId ?? fresh[0]?.file.id ?? null
      }
    }),

  /**
   * Removing from the queue also releases the file in the main process.
   *
   * The import registry refuses a path it has already seen, so dropping a row
   * here without telling it would make that file impossible to add again for the
   * rest of the session. The side effect lives inside the action rather than at
   * the call sites because there are several of them and one that forgets is a
   * bug nobody would think to look for.
   */
  removeItems: (ids) =>
    set((state) => {
      const drop = new Set(ids)
      const items = state.items.filter((item) => !drop.has(item.file.id))
      const selectedId =
        state.selectedId && drop.has(state.selectedId)
          ? (items[0]?.file.id ?? null)
          : state.selectedId

      void window.bico.files.release([...ids])
      return { items, selectedId }
    }),

  clearQueue: () => {
    void window.bico.files.clear()
    set({ items: [], selectedId: null, progress: null, summary: null })
  },

  select: (id) => set({ selectedId: id }),

  applyBatch: (inspections, jobs) =>
    set((state) => {
      if (inspections.size === 0 && jobs.size === 0) return state

      // One walk over the queue however many rows changed. Rows that did not
      // change keep their identity, so nothing downstream rerenders for them.
      let remaining = inspections.size + jobs.size
      const items = state.items.map((item) => {
        if (remaining === 0) return item
        const id = item.file.id
        const inspection = inspections.get(id)
        const update = jobs.get(id)
        if (!inspection && !update) return item

        let next = item
        if (inspection) {
          remaining -= 1
          next = {
            ...next,
            thumbnail: inspection.thumbnail,
            probe: inspection.probe,
            inspected: true
          }
        }
        if (update) {
          remaining -= 1
          const running = update.state === 'running'
          next = {
            ...next,
            state: update.state,
            // Which backend takes an image is only decided once it finishes, so
            // a running row shows no backend rather than a guess.
            backend: running ? null : update.backend,
            device: running ? '' : update.device,
            outputSize: update.outputSize,
            durationMs: update.durationMs,
            outputs: update.outputs,
            error: update.error
          }
        }
        return next
      })

      return { items }
    }),

  resetJobStates: (ids) =>
    set((state) => {
      const only = ids ? new Set(ids) : null
      return {
        items: state.items.map((item) =>
          only && !only.has(item.file.id)
            ? item
            : {
                ...item,
                state: 'queued',
                backend: null,
                device: '',
                outputSize: 0,
                durationMs: 0,
                outputs: [],
                error: null
              }
        ),
        summary: null
      }
    }),

  patchSettings: (patch) =>
    set((state) => ({
      settings: deepMerge(state.settings, patch),
      presetDirty: true
    })),

  replaceSettings: (settings) => set({ settings, presetDirty: true }),

  applyPreset: (preset) =>
    set(() => ({
      // A preset always starts from the defaults rather than from whatever was
      // on screen. Layering it on top of the current settings would leak the
      // previous preset's watermark or crop into the new one.
      settings: deepMerge(cloneDeep(DEFAULT_SETTINGS), preset.settings),
      activePresetId: preset.id,
      presetDirty: false
    })),

  setPresets: (presets) => set({ presets }),

  setPrefs: (prefs) => set({ prefs, prefsLoaded: true }),
  patchPrefs: (patch) => set((state) => ({ prefs: { ...state.prefs, ...patch } })),

  setProgress: (progress) => set({ progress }),
  setSummary: (summary) => set({ summary }),

  setGpu: (gpu) => set({ gpu }),
  setSystem: (system) => set({ system }),

  patchWatchConfig: (patch) =>
    set((state) => ({ watchConfig: { ...state.watchConfig, ...patch } })),
  setWatchStatus: (watchStatus) => set({ watchStatus }),

  setPanel: (openPanel) => set({ openPanel }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen })
}))

/** Thumbnail size the queue requests, exported so the grid matches the table. */
export const QUEUE_THUMBNAIL_SIZE = THUMBNAIL_SIZE
