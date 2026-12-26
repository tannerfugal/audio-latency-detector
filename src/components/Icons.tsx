import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const iconProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  strokeWidth: 1.9,
  viewBox: '0 0 24 24',
  'aria-hidden': true,
}

export function BrandMark(props: IconProps) {
  return (
    <svg {...iconProps} {...props} viewBox="0 0 48 24">
      <path d="M1 13h8l3.5-10 6 19L24 6l4.5 13L33 13h14" />
    </svg>
  )
}

export function SpeakerIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <path d="M5 9H2v6h3l5 4V5L5 9Z" />
      <path d="M14 8.2a5 5 0 0 1 0 7.6M17 5.2a9 9 0 0 1 0 13.6" />
    </svg>
  )
}

export function MicrophoneIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <rect x="8" y="2.5" width="8" height="13" rx="4" />
      <path d="M4.5 11.5a7.5 7.5 0 0 0 15 0M12 19v3M8.5 22h7" />
    </svg>
  )
}

export function ChevronIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <path d="m7 9.5 5 5 5-5" />
    </svg>
  )
}

export function PlayIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props} fill="currentColor" stroke="none">
      <path d="M7.5 4.8a1 1 0 0 1 1.53-.84l10 7.2a1 1 0 0 1 0 1.68l-10 7.2a1 1 0 0 1-1.53-.84V4.8Z" />
    </svg>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <path d="m7 12.5 3.2 3.2L17.5 8" />
    </svg>
  )
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3M12 14.5v2" />
    </svg>
  )
}

export function AlertIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </svg>
  )
}

export function StopIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props} fill="currentColor" stroke="none">
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  )
}

export function HelpIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.25a2.6 2.6 0 0 1 5.15.5c0 2.15-2.65 2.3-2.65 4M12 17h.01" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...iconProps} {...props}>
      <path d="m6 6 12 12M6 18 18 6" />
    </svg>
  )
}
