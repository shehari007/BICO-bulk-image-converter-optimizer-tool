/** The first run and post upgrade welcome screen. */
export const welcome = {
  'welcome.version': 'Version {version}',
  'welcome.intro':
    'BICO converts and optimises images in bulk on this machine. Nothing is uploaded, and originals stay untouched unless you ask.',
  'welcome.whatsNew': 'New in {version}',
  'welcome.dontShowAgain': 'Do not show this again',
  'welcome.start': 'Get started',
  'welcome.facts.aria': 'Detected hardware',

  'welcome.fact.processor': 'Processor',
  'welcome.fact.processorValue': '{cpu}, {threads} threads',
  'welcome.fact.workers': 'Worker threads',
  'welcome.fact.workersValue': '{count} running',
  'welcome.fact.graphics': 'Graphics',
  'welcome.fact.graphicsNone': 'No usable adapter, conversions run on the processor',

  'welcome.highlight.speed.title': 'Faster batches',
  'welcome.highlight.speed.body':
    'Every worker thread now encodes at the same time. Before, at most four images were in progress at once whatever your core count, so a large run finishes about one and a half times sooner on a ten core machine, with more to gain on bigger ones.',
  'welcome.highlight.queue.title': 'A queue that keeps up',
  'welcome.highlight.queue.body':
    'Thumbnails and results reach the list in batches, so ten thousand rows import, update and scroll as smoothly as ten.',
  'welcome.highlight.sort.title': 'Sort and filter',
  'welcome.highlight.sort.body':
    'Sort by name, dimensions, size, output or status, see how many images each filter holds, and double click a row to preview it.',
  'welcome.highlight.retry.title': 'Retry only what failed',
  'welcome.highlight.retry.body':
    'Rerun just the failed images from the run summary or the command palette, with whatever settings are on screen now.',
  'welcome.highlight.reveal.title': 'Follow every file',
  'welcome.highlight.reveal.body':
    'Rows show which images are being converted right now, and each finished one opens its result in your file manager.',
  'welcome.highlight.workspace.title': 'A redesigned workspace',
  'welcome.highlight.workspace.body':
    'Settings sit in an inspector beside the queue, the panes meet edge to edge, colour is kept for what it means, and on macOS the toolbar is the title bar. Underneath it all, Electron 45 and the latest sharp.'
} as const
