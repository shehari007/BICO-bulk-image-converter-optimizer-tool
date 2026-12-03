import { useCallback, useRef, useState } from 'react'
import { Button, Typography } from 'antd'
import { FileAddOutlined, FolderAddOutlined, InboxOutlined } from '@ant-design/icons'
import { READABLE_EXTENSIONS } from '@shared/formats'
import { pickAndAddFiles, pickAndAddFolder } from '../actions'
import { useLocale, useT } from '../i18n'
import type { TranslationKey } from '../i18n'
import { Glyph } from './Glyph'

const { Text, Title } = Typography

/** Built from the reader list so the copy can never claim an unsupported input. */
const SUPPORTED_INPUTS = READABLE_EXTENSIONS.map((extension) => extension.toUpperCase()).join(', ')

const FEATURE_KEYS: TranslationKey[] = [
  'dropzone.feature.recursive',
  'dropzone.feature.nondestructive',
  'dropzone.feature.formats'
]

/**
 * The empty state.
 *
 * Importing is deliberately not handled here. The whole window is a drop target
 * and the shell owns that handler, including the counter that dismisses the
 * full screen overlay. Claiming the event here as well would import twice, and
 * stopping it from bubbling would leave the overlay stuck on screen because the
 * shell never sees the drop that would clear it. All this component does is
 * highlight itself while a drag is over it.
 */
export function DropZone(): React.JSX.Element {
  const t = useT()
  const { n } = useLocale()

  const [over, setOver] = useState(false)
  // Drag events fire for every descendant, so only a counter can tell a real
  // exit from a move between the icon and the buttons.
  const depth = useRef(0)

  const handleDragEnter = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return
    depth.current += 1
    setOver(true)
  }, [])

  const handleDragLeave = useCallback(() => {
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setOver(false)
  }, [])

  const handleDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    // The shell handler does the work. Only the hover styling is reset here, and
    // the event is left to bubble.
    depth.current = 0
    setOver(false)
    void event
  }, [])

  return (
    <div
      className={over ? 'bico-dropzone is-over' : 'bico-dropzone'}
      onClick={() => void pickAndAddFiles()}
      onDragEnter={handleDragEnter}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <Glyph icon={<InboxOutlined />} tone="slate" size="xl" style={{ marginBlockEnd: 6 }} />

      <Title level={5} style={{ margin: 0, fontSize: 17 }}>
        {t('dropzone.title')}
      </Title>

      <Text type="secondary" style={{ maxWidth: '48ch' }}>
        {t('dropzone.body')}
      </Text>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          justifyContent: 'center',
          marginBlock: 8
        }}
      >
        <Button
          type="primary"
          icon={<FileAddOutlined style={{ fontSize: 15 }} />}
          onClick={(event) => {
            event.stopPropagation()
            void pickAndAddFiles()
          }}
        >
          {t('toolbar.addImages')}
        </Button>

        <Button
          icon={<FolderAddOutlined style={{ fontSize: 15 }} />}
          onClick={(event) => {
            event.stopPropagation()
            void pickAndAddFolder()
          }}
        >
          {t('toolbar.addFolder')}
        </Button>
      </div>

      {/* What happens to dropped files, as one quiet line rather than a row of
          badges competing with the two buttons above it. */}
      <Text type="secondary" style={{ fontSize: 12 }}>
        {FEATURE_KEYS.map((key) => t(key, { count: n(READABLE_EXTENSIONS.length) })).join('  ·  ')}
      </Text>

      <Text type="secondary" style={{ maxWidth: '60ch', fontSize: 11, opacity: 0.8 }}>
        {t('dropzone.formats', { list: SUPPORTED_INPUTS })}
      </Text>
    </div>
  )
}
