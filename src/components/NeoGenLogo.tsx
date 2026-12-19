import React from 'react'

interface NeoGenLogoProps {
  size?: number
  className?: string
}

export const NeoGenIcon: React.FC<NeoGenLogoProps> = ({ size = 32, className = '' }) => (
  <img
    src="/app/neogen-logo.png"
    alt="NeoGen"
    width={size}
    height={size}
    className={className}
    style={{ objectFit: 'contain' }}
  />
)

export const NeoGenWordmark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`font-extrabold tracking-tight flex items-center gap-0 ${className}`}>
    <a href="https://neogenworld.com" className="text-accent hover:opacity-80 transition-opacity">Neo</a>
    <a href="/app" className="text-t1 hover:opacity-80 transition-opacity">Gen</a>
  </span>
)

const NeoGenLogo: React.FC<{ size?: number }> = ({ size = 32 }) => (
  <div className="flex items-center gap-2">
    <NeoGenIcon size={size} />
    <NeoGenWordmark className="text-lg" />
  </div>
)

export default NeoGenLogo
