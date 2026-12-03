/**
 * What the welcome screen shows as new in this release.
 *
 * Kept here rather than parsed out of CHANGELOG.md because the welcome screen is
 * translated and the changelog is not. Each entry is a pair of translation keys,
 * so the list itself is structure and the words live in the dictionaries.
 *
 * The `version` field is what decides whether the screen returns after an
 * upgrade, so it must be bumped whenever this list changes.
 */
export interface ReleaseHighlight {
  id: string
  /** Key for the short heading. */
  titleKey: string
  /** Key for the one sentence explanation. */
  bodyKey: string
  /** Icon tone, matching the Glyph tones in the renderer. */
  tone: 'slate' | 'accent' | 'green' | 'amber' | 'rose'
}

export const RELEASE_VERSION = '3.1.0'

export const RELEASE_HIGHLIGHTS: ReleaseHighlight[] = [
  {
    id: 'speed',
    titleKey: 'welcome.highlight.speed.title',
    bodyKey: 'welcome.highlight.speed.body',
    tone: 'slate'
  },
  {
    id: 'queue',
    titleKey: 'welcome.highlight.queue.title',
    bodyKey: 'welcome.highlight.queue.body',
    tone: 'slate'
  },
  {
    id: 'sort',
    titleKey: 'welcome.highlight.sort.title',
    bodyKey: 'welcome.highlight.sort.body',
    tone: 'slate'
  },
  {
    id: 'retry',
    titleKey: 'welcome.highlight.retry.title',
    bodyKey: 'welcome.highlight.retry.body',
    tone: 'slate'
  },
  {
    id: 'reveal',
    titleKey: 'welcome.highlight.reveal.title',
    bodyKey: 'welcome.highlight.reveal.body',
    tone: 'slate'
  },
  {
    id: 'workspace',
    titleKey: 'welcome.highlight.workspace.title',
    bodyKey: 'welcome.highlight.workspace.body',
    tone: 'slate'
  }
]
