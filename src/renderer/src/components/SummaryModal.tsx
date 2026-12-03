import { useCallback, useMemo } from 'react'
import { App as AntApp, Button, Collapse, List, Modal, Space, Typography } from 'antd'
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  DeploymentUnitOutlined,
  ExclamationCircleOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  MinusCircleOutlined,
  RedoOutlined
} from '@ant-design/icons'
import { formatCapabilities } from '@shared/formats'
import { errorMessage, percentOf } from '@shared/utils'
import { retryFailed } from '../actions'
import { useAppStore } from '../store/useAppStore'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { useFormatBytes, useLocale, useT } from '../i18n'
import { Glyph } from './Glyph'
import { useRunDuration } from './StatsStrip'

const { Paragraph, Text } = Typography

interface SummaryModalProps {
  open: boolean
  onClose: () => void
}

interface StatTile {
  label: string
  value: string
  /** A short qualifier set beside the value, such as the share saved. */
  note?: { text: string; colour: string }
}

const SECTION_TITLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8
}

/**
 * The report shown once a run stops.
 *
 * Numbers come from the summary the main process built while it worked rather
 * than from anything recounted here, so what the user reads is exactly what was
 * written to the history file.
 */
export function SummaryModal(props: SummaryModalProps): React.JSX.Element {
  const { open, onClose } = props

  const { message } = AntApp.useApp()
  const { width } = useBreakpoint()
  const t = useT()
  const { n } = useLocale()
  const formatBytes = useFormatBytes()
  const runDuration = useRunDuration()
  const summary = useAppStore((state) => state.summary)
  // Counted from the queue rather than the summary, because a retry is only
  // possible for rows that are still in it and still failed.
  const retryable = useAppStore((state) =>
    state.items.reduce((count, item) => count + (item.state === 'failed' ? 1 : 0), 0)
  )

  const tiles = useMemo<StatTile[]>(() => {
    if (!summary) return []

    const average = summary.processed > 0 ? summary.durationMs / summary.processed : 0

    return [
      {
        label: t('summary.tile.converted'),
        value: n(summary.processed)
      },
      {
        label: t('summary.tile.failed'),
        value: n(summary.failed)
      },
      {
        label: t('summary.tile.skipped'),
        value: n(summary.skipped)
      },
      {
        label: t('summary.tile.totalTime'),
        value: runDuration(summary.durationMs)
      },
      {
        label: t('summary.tile.averagePerImage'),
        value: runDuration(average)
      },
      {
        label: t('summary.tile.sizeBefore'),
        value: formatBytes(summary.bytesIn)
      },
      {
        label: t('summary.tile.sizeAfter'),
        value: formatBytes(summary.bytesOut)
      },
      {
        // The share sits beside the bytes rather than in a tile of its own. As
        // a ninth tile it was left alone on a third row, cut to "78.2 perc...".
        label: t('summary.tile.saved'),
        value: formatBytes(Math.max(0, summary.savedBytes)),
        note:
          summary.savedPercent > 0
            ? {
                text: t('summary.tile.savedShare', {
                  percent: n(summary.savedPercent, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1
                  })
                }),
                colour: 'var(--bico-success)'
              }
            : undefined
      }
    ]
  }, [formatBytes, n, runDuration, summary, t])

  const copyErrors = useCallback(async (): Promise<void> => {
    if (!summary) return
    const text = summary.errors
      .map((failure) => `${failure.fileName}: ${failure.message}`)
      .join('\n')
    try {
      await window.bico.system.copyText(text)
      void message.success(t('summary.errors.copied'))
    } catch (error) {
      void message.error(errorMessage(error))
    }
  }, [message, summary, t])

  if (!summary) {
    return <Modal open={false} footer={null} onCancel={onClose} />
  }

  // The outcome is said once, in words, with one small mark in the colour that
  // means it. A seventy pixel badge above the title said the same thing louder.
  const outcome = summary.cancelled
    ? { icon: <MinusCircleOutlined />, colour: 'var(--bico-text-secondary)' }
    : summary.failed > 0
      ? { icon: <ExclamationCircleOutlined />, colour: 'var(--bico-warning)' }
      : { icon: <CheckCircleOutlined />, colour: 'var(--bico-success)' }

  const title = summary.cancelled
    ? t('summary.result.cancelled')
    : summary.failed > 0
      ? t('summary.result.partial')
      : t('summary.result.success')

  const formatName = formatCapabilities(summary.format)?.label ?? t('summary.format.original')

  const subTitle = summary.cancelled
    ? t('summary.subtitle.cancelled', {
        processed: n(summary.processed),
        total: n(summary.total)
      })
    : summary.failed > 0
      ? t('summary.subtitle.partial', {
          processed: n(summary.processed),
          total: n(summary.total),
          format: formatName,
          failed: n(summary.failed)
        })
      : t('summary.subtitle.success', {
          processed: n(summary.processed),
          format: formatName,
          duration: runDuration(summary.durationMs)
        })

  const laneTotal = summary.gpuCount + summary.cpuCount
  const gpuShare = percentOf(summary.gpuCount, laneTotal)
  const shareText = (value: number): string => n(Math.round(value))

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={t('summary.title')}
      width={Math.min(760, Math.max(320, width - 48))}
      footer={
        <Space wrap style={{ justifyContent: 'flex-end' }}>
          {retryable > 0 && (
            <Button
              icon={<Glyph bare icon={<RedoOutlined />} tone="slate" size="md" />}
              onClick={() => void retryFailed()}
            >
              {t('summary.retry', { count: n(retryable) })}
            </Button>
          )}
          <Button type="primary" onClick={onClose}>
            {t('action.close')}
          </Button>
        </Space>
      }
    >
      <div className="bico-outcome">
        <span className="bico-outcome-mark" style={{ color: outcome.colour }} aria-hidden>
          {outcome.icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="bico-outcome-title">{title}</div>
          <Text type="secondary">{subTitle}</Text>
        </div>
      </div>

      <div className="bico-stats">
        {tiles.map((tile) => (
          <div className="bico-stat" key={tile.label}>
            <div className="bico-stat-body">
              <div className="bico-stat-value">
                {tile.value}
                {tile.note && (
                  <span className="bico-stat-note" style={{ color: tile.note.colour }}>
                    {tile.note.text}
                  </span>
                )}
              </div>
              <div className="bico-stat-label">{tile.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ marginBlockStart: 20 }}>
        <div className="bico-section-title" style={SECTION_TITLE}>
          <Glyph bare icon={<DeploymentUnitOutlined />} tone="violet" size="sm" />
          {t('summary.lanes.title')}
        </div>
        {laneTotal === 0 ? (
          <Text type="secondary">{t('summary.lanes.empty')}</Text>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                height: 10,
                borderRadius: 999,
                overflow: 'hidden',
                background: 'var(--bico-surface-overlay)'
              }}
              role="img"
              aria-label={t('summary.lanes.aria', {
                gpu: n(summary.gpuCount),
                cpu: n(summary.cpuCount)
              })}
            >
              <div style={{ flex: `${summary.gpuCount} 0 0`, background: 'var(--bico-gpu)' }} />
              <div style={{ flex: `${summary.cpuCount} 0 0`, background: 'var(--bico-cpu)' }} />
            </div>
            <Space size={16} wrap style={{ marginBlockStart: 8, fontSize: 12 }}>
              <span className="bico-statusbar-item">
                <span className="bico-dot" style={{ background: 'var(--bico-gpu)' }} />
                {t('summary.lanes.gpu', {
                  count: n(summary.gpuCount),
                  percent: shareText(gpuShare)
                })}
              </span>
              <span className="bico-statusbar-item">
                <span className="bico-dot" style={{ background: 'var(--bico-cpu)' }} />
                {t('summary.lanes.cpu', {
                  count: n(summary.cpuCount),
                  percent: shareText(100 - gpuShare)
                })}
              </span>
            </Space>
          </>
        )}
      </div>

      <div style={{ marginBlockStart: 20 }}>
        <div className="bico-section-title" style={SECTION_TITLE}>
          <Glyph bare icon={<FolderOpenOutlined />} tone="slate" size="sm" />
          {t('summary.output.title')}
        </div>
        <Paragraph
          className="bico-selectable"
          style={{ marginBlockEnd: 8, overflowWrap: 'anywhere' }}
        >
          {summary.outputLocation ? (
            // A filesystem path is Latin text with its own separators, so it is
            // isolated rather than reordered by an Arabic paragraph around it.
            <span dir="ltr">{summary.outputLocation}</span>
          ) : (
            t('summary.output.unknown')
          )}
        </Paragraph>
        <Space wrap>
          <Button
            icon={<Glyph bare icon={<FolderOpenOutlined />} tone="slate" size="md" />}
            disabled={!summary.outputLocation}
            onClick={() => void window.bico.system.openPath(summary.outputLocation)}
          >
            {t('action.open')}
          </Button>
          <Button
            icon={<Glyph bare icon={<FileSearchOutlined />} tone="cyan" size="md" />}
            disabled={!summary.outputLocation}
            onClick={() => void window.bico.system.revealPath(summary.outputLocation)}
          >
            {t('action.showInFolder')}
          </Button>
          {summary.reportPath && (
            <Button
              icon={<Glyph bare icon={<FileTextOutlined />} tone="slate" size="md" />}
              onClick={() => {
                if (summary.reportPath) void window.bico.system.openPath(summary.reportPath)
              }}
            >
              {t('summary.output.openReport')}
            </Button>
          )}
        </Space>
      </div>

      {summary.errors.length > 0 && (
        <Collapse
          size="small"
          style={{ marginBlockStart: 20 }}
          expandIconPlacement="start"
          items={[
            {
              key: 'failures',
              label: (
                <span style={SECTION_TITLE}>
                  <Glyph bare icon={<CloseCircleOutlined />} tone="rose" size="sm" />
                  {summary.errors.length === 1
                    ? t('summary.errors.one')
                    : t('summary.errors.many', { count: n(summary.errors.length) })}
                </span>
              ),
              children: (
                <>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    style={{ marginBlockEnd: 10 }}
                    onClick={() => void copyErrors()}
                  >
                    {t('summary.errors.copy')}
                  </Button>
                  <List
                    size="small"
                    dataSource={summary.errors}
                    rowKey={(failure) => failure.fileId}
                    renderItem={(failure) => (
                      <List.Item>
                        <div style={{ minWidth: 0 }}>
                          <div className="bico-truncate" style={{ fontWeight: 550 }}>
                            {failure.fileName}
                          </div>
                          <Text type="secondary" style={{ overflowWrap: 'anywhere' }}>
                            {failure.message}
                          </Text>
                        </div>
                      </List.Item>
                    )}
                  />
                </>
              )
            }
          ]}
        />
      )}
    </Modal>
  )
}
