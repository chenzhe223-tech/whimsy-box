export function MeridianLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="MERIDIAN Radar Logo by DAVYLAB"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id="mBgInline" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#050914" />
          <stop offset="55%" stopColor="#0F1F44" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id="mRingInline" x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#818CF8" />
        </linearGradient>
        <linearGradient id="mSweepInline" x1="32" y1="32" x2="50" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
          <stop offset="100%" stopColor="#FBBF24" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient
          id="mGlowInline"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(43 21) scale(11)"
        >
          <stop offset="0%" stopColor="#FDE047" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#F59E0B" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#mBgInline)" />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="14"
        stroke="#E2E8F0"
        strokeOpacity="0.22"
        strokeWidth="1.3"
      />
      <path d="M32 32 L32 12 A20 20 0 0 1 50 22 Z" fill="url(#mSweepInline)" />
      <circle cx="32" cy="32" r="19.5" stroke="url(#mRingInline)" strokeWidth="2.1" />
      <ellipse
        cx="32"
        cy="32"
        rx="9.5"
        ry="19.5"
        stroke="#93C5FD"
        strokeOpacity="0.72"
        strokeWidth="1.5"
      />
      <line
        x1="32"
        y1="12.5"
        x2="32"
        y2="51.5"
        stroke="#E2E8F0"
        strokeOpacity="0.6"
        strokeWidth="1.3"
      />
      <path
        d="M13 32 Q32 38 51 32"
        stroke="#38BDF8"
        strokeOpacity="0.78"
        strokeWidth="1.5"
        fill="none"
      />
      <path
        d="M16 23 Q32 27.5 48 23"
        stroke="#94A3B8"
        strokeOpacity="0.38"
        strokeWidth="1.1"
        fill="none"
      />
      <circle cx="43" cy="21" r="10" fill="url(#mGlowInline)" />
      <circle cx="43" cy="21" r="3.6" fill="#FBBF24" />
      <circle cx="43" cy="21" r="1.6" fill="#FFFFFF" />
    </svg>
  );
}

export const DavyLabLogo = MeridianLogo;
