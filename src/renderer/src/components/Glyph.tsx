import type { ReactNode } from 'react'

/**
 * The icon tones.
 *
 * Named by role rather than by colour, so a call site says what an icon is for
 * and this file decides what that looks like. The painting tones read custom
 * properties published by theme/tokens.ts, which swap their ramp with the base
 * so they stay legible on all eight themes.
 */
export type GlyphTone =
  'accent' | 'violet' | 'green' | 'amber' | 'rose' | 'cyan' | 'teal' | 'orange' | 'pink' | 'slate'

export type GlyphSize = 'sm' | 'md' | 'lg' | 'xl'

/**
 * Colour is reserved for meaning.
 *
 * 3.0 gave every icon a hue of its own on a tile tinted to match, so the
 * sidebar, the stat strip and every dialog read as a rainbow of identical
 * chips. That is decoration, and it drowned out the few colours that actually
 * say something. Now only four tones paint: the accent for the thing you act
 * on, and green, rose and amber for done, destructive or failed, and needs
 * attention. Every other tone resolves to the neutral icon colour, so a call
 * site can keep naming the role it had without the role turning into paint.
 */
const TONE_COLOR: Record<GlyphTone, string> = {
  accent: 'var(--bico-accent)',
  green: 'var(--bico-tone-green)',
  rose: 'var(--bico-tone-rose)',
  amber: 'var(--bico-tone-amber)',
  violet: 'var(--bico-text-secondary)',
  cyan: 'var(--bico-text-secondary)',
  teal: 'var(--bico-text-secondary)',
  orange: 'var(--bico-text-secondary)',
  pink: 'var(--bico-text-secondary)',
  slate: 'var(--bico-text-secondary)'
}

const SIZE: Record<GlyphSize, { box: number; icon: number; radius: number }> = {
  sm: { box: 24, icon: 14, radius: 5 },
  md: { box: 30, icon: 16, radius: 6 },
  lg: { box: 36, icon: 18, radius: 7 },
  xl: { box: 48, icon: 24, radius: 9 }
}

export interface GlyphProps {
  icon: ReactNode
  tone?: GlyphTone
  size?: GlyphSize
  /** Renders the icon alone, without its keycap. */
  bare?: boolean
  title?: string
  className?: string
  style?: React.CSSProperties
}

/**
 * An icon, optionally seated in a keycap.
 *
 * The keycap is a hairline square on the raised surface: enough to give an
 * empty state or a list of facts a fixed column to line up on, quiet enough
 * that it never competes with the content beside it.
 */
export function Glyph(props: GlyphProps): React.JSX.Element {
  const { icon, tone = 'accent', size = 'md', bare = false, title, className, style } = props
  const colour = TONE_COLOR[tone]
  const dimensions = SIZE[size]

  if (bare) {
    return (
      <span
        className={className}
        title={title}
        aria-hidden={title ? undefined : true}
        style={{
          color: colour,
          fontSize: dimensions.icon,
          lineHeight: 1,
          display: 'inline-flex',
          flex: '0 0 auto',
          ...style
        }}
      >
        {icon}
      </span>
    )
  }

  return (
    <span
      className={className}
      title={title}
      aria-hidden={title ? undefined : true}
      style={{
        width: dimensions.box,
        height: dimensions.box,
        flex: '0 0 auto',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: dimensions.radius,
        fontSize: dimensions.icon,
        lineHeight: 1,
        color: colour,
        background: 'var(--bico-surface-raised)',
        border: '1px solid var(--bico-border)',
        ...style
      }}
    >
      {icon}
    </span>
  )
}

/**
 * Tones assigned to the settings sections, kept beside the component that
 * defines them so the two cannot drift apart.
 *
 * All neutral. A section is found by its name and its place in the list; a
 * colour per section only made the panel louder without making it faster to
 * scan, and it spent the accent on a heading instead of on the control.
 */
/* eslint-disable-next-line react-refresh/only-export-components */
export const SECTION_TONES = {
  format: 'slate',
  resize: 'slate',
  transform: 'slate',
  adjust: 'slate',
  watermark: 'slate',
  metadata: 'slate',
  output: 'slate',
  variants: 'slate',
  smart: 'slate',
  performance: 'slate'
} as const satisfies Record<string, GlyphTone>
