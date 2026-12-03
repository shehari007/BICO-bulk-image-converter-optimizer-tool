import { QUEUE_THUMBNAIL_SIZE, useAppStore } from './useAppStore'
import type { Inspection } from './useAppStore'
import type { JobUpdate, LogRecord } from '@shared/types'

/**
 * Per row updates are coalesced and applied together.
 *
 * A run over ten thousand files sends twenty thousand job updates, and the
 * import beforehand sends ten thousand thumbnails. Applied one at a time, each
 * of those copied the whole queue and rerendered everything subscribed to it,
 * which is quadratic in the queue length and is what made a large run stutter
 * long before the converter itself was the bottleneck. Collected here, keyed by
 * file so a later update for the same row replaces an earlier one, they reach
 * the store a few dozen times a second in a single pass.
 */
const FLUSH_INTERVAL_MS = 40
const pendingInspections = new Map<string, Inspection>()
const pendingJobs = new Map<string, JobUpdate>()
let flushTimer: ReturnType<typeof setTimeout> | null = null

/** Applies everything collected so far. Safe to call at any time. */
export function flushPendingUpdates(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (pendingInspections.size === 0 && pendingJobs.size === 0) return

  const inspections = new Map(pendingInspections)
  const jobs = new Map(pendingJobs)
  pendingInspections.clear()
  pendingJobs.clear()
  useAppStore.getState().applyBatch(inspections, jobs)
}

function scheduleFlush(): void {
  if (flushTimer === null) flushTimer = setTimeout(flushPendingUpdates, FLUSH_INTERVAL_MS)
}

/** Drops anything still waiting, used when the queue it belongs to is cleared. */
export function discardPendingUpdates(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  pendingInspections.clear()
  pendingJobs.clear()
}

/** Ring buffer of recent log lines for the diagnostics panel. */
const LOG_LIMIT = 400
const logBuffer: LogRecord[] = []
const logSubscribers = new Set<(records: readonly LogRecord[]) => void>()

export function recentLogs(): readonly LogRecord[] {
  return logBuffer
}

export function subscribeLogs(listener: (records: readonly LogRecord[]) => void): () => void {
  logSubscribers.add(listener)
  return () => logSubscribers.delete(listener)
}

/**
 * Thumbnails are fetched a few at a time.
 *
 * Importing ten thousand files and firing ten thousand concurrent IPC calls
 * would saturate the channel and stall every other message, including the run
 * progress the user is actually watching. A small semaphore keeps the queue
 * filling in visible order without ever monopolising the bridge.
 */
class ThumbnailLoader {
  private readonly pending: string[] = []
  private readonly seen = new Set<string>()
  private active = 0
  private readonly limit = 4

  enqueue(fileId: string): void {
    if (this.seen.has(fileId)) return
    this.seen.add(fileId)
    this.pending.push(fileId)
    this.pump()
  }

  reset(): void {
    this.pending.length = 0
    this.seen.clear()
  }

  private pump(): void {
    while (this.active < this.limit && this.pending.length > 0) {
      const fileId = this.pending.shift()
      if (!fileId) return
      this.active += 1

      void Promise.all([
        window.bico.files.thumbnail(fileId, QUEUE_THUMBNAIL_SIZE),
        window.bico.files.probe(fileId)
      ])
        .then(([thumbnail, probe]) => {
          pendingInspections.set(fileId, { thumbnail: thumbnail?.dataUrl ?? null, probe })
          scheduleFlush()
        })
        .catch(() => {
          // A file that cannot be read still belongs in the queue, it just
          // shows the placeholder icon and fails loudly when the run reaches it.
          pendingInspections.set(fileId, { thumbnail: null, probe: null })
          scheduleFlush()
        })
        .finally(() => {
          this.active -= 1
          this.pump()
        })
    }
  }
}

export const thumbnailLoader = new ThumbnailLoader()

/**
 * Connects the main process event stream to the store.
 *
 * Called once from the app root. Returns a disposer so React strict mode's
 * double mount in development does not leave a duplicate set of listeners
 * behind, which would double count every progress update.
 */
export function connectBridge(): () => void {
  const store = useAppStore.getState()

  const disposers = [
    window.bico.on.jobUpdate((update) => {
      pendingJobs.set(update.fileId, update)
      scheduleFlush()
    }),

    window.bico.on.runProgress((progress) => {
      useAppStore.getState().setProgress(progress)
    }),

    window.bico.on.runComplete((summary) => {
      // The summary and the rows it describes have to agree the moment the
      // report opens, so the last few row updates are applied first.
      flushPendingUpdates()
      const state = useAppStore.getState()
      state.setSummary(summary)
      state.setPanel('summary')

      if (state.prefs.openOutputWhenDone && summary.outputLocation) {
        void window.bico.system.openPath(summary.outputLocation)
      }
    }),

    window.bico.on.log((record) => {
      logBuffer.push(record)
      if (logBuffer.length > LOG_LIMIT) logBuffer.splice(0, logBuffer.length - LOG_LIMIT)
      for (const listener of logSubscribers) listener(logBuffer)
    }),

    window.bico.on.watchStatus((status) => {
      useAppStore.getState().setWatchStatus(status)
    }),

    window.bico.on.openFiles((paths) => {
      void importPaths(paths)
    }),

    // The stylesheet reserves room for the macOS traffic lights, which are not
    // drawn in full screen, so it needs to know when to give the room back.
    window.bico.on.fullScreen((fullScreen) => {
      document.documentElement.dataset.fullscreen = String(fullScreen)
    })
  ]

  // Preferences and presets are read once at startup. Both are small and the
  // main process is the source of truth for them.
  void window.bico.prefs.load().then((prefs) => useAppStore.getState().setPrefs(prefs))
  void window.bico.presets.list().then((presets) => useAppStore.getState().setPresets(presets))
  void window.bico.system.info().then((info) => useAppStore.getState().setSystem(info))

  store.setSidebarOpen(window.innerWidth >= 1024)
  window.bico.ready()

  return () => {
    for (const dispose of disposers) dispose()
    discardPendingUpdates()
  }
}

/** Shared entry point for every way files enter the queue. */
export async function importPaths(paths: readonly string[]): Promise<number> {
  if (paths.length === 0) return 0

  const result = await window.bico.files.add([...paths], { recursive: true, minBytes: 64 })
  const store = useAppStore.getState()
  store.addFiles(result.files)

  for (const file of result.files) thumbnailLoader.enqueue(file.id)

  return result.files.length
}

/** Persists a preference change to disk and to the store in one step. */
export function savePrefs(patch: Parameters<typeof window.bico.prefs.save>[0]): void {
  useAppStore.getState().patchPrefs(patch)
  void window.bico.prefs.save(patch)
}
