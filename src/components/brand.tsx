export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-serif tracking-[0.18em] text-ink ${className}`} aria-label="LEXVYRA">
      LEXVYRA
    </span>
  );
}

export function Monogram({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#1f4d3a" />
      <path d="M10 8v16h12" stroke="#f8f6f0" strokeWidth="2.2" fill="none" strokeLinecap="square" />
      <path d="M16 8l3.2 9L22.4 8" stroke="#f8f6f0" strokeWidth="1.6" fill="none" opacity="0.75" />
    </svg>
  );
}
