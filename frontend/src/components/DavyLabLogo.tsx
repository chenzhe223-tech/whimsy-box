export function DavyLabLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="DAVYLAB Brand Logo"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id="dlBgInline" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="dlArcInline" x1="16" y1="14" x2="48" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#A78BFA" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#dlBgInline)" />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="14"
        stroke="#FFFFFF"
        strokeOpacity="0.18"
        strokeWidth="1.5"
      />
      <path
        d="M18 17H31C40.3888 17 48 23.7157 48 32C48 40.2843 40.3888 47 31 47H18V17Z"
        stroke="#F8FAFC"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      <path
        d="M25 25.5H30.5C35.2 25.5 39 28.4 39 32C39 35.6 35.2 38.5 30.5 38.5H25"
        stroke="url(#dlArcInline)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="46" cy="18" r="4.5" fill="#38BDF8" />
      <circle cx="46" cy="18" r="2" fill="#FFFFFF" />
    </svg>
  );
}
