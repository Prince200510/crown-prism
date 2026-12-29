import React from 'react';

export interface CrownPrismLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function CrownPrismLogo({ size = 28, showWordmark = true, className = '' }: CrownPrismLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect x="2" y="2" width="32" height="32" rx="9.5" fill="url(#cpBgGrad)" />
        <rect x="2.5" y="2.5" width="31" height="31" rx="9" stroke="url(#cpRimGrad)" strokeOpacity="0.45" />
        <path
          d="M18 8.5L26.5 23.5H9.5L18 8.5Z"
          fill="url(#cpPrismFacet)"
          fillOpacity="0.28"
        />
        <path
          d="M8.5 23.5L11 13.5L15.4 17.5L18 10L20.6 17.5L25 13.5L27.5 23.5H8.5Z"
          stroke="#F5F3FF"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M18 10V23.5"
          stroke="#DDD6FE"
          strokeOpacity="0.65"
          strokeWidth="1.25"
        />
        <path
          d="M10.5 26.5H25.5"
          stroke="#C4B5FD"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M18 6.8L19.4 8.2L18 9.6L16.6 8.2L18 6.8Z"
          fill="#E9D5FF"
        />
        <defs>
          <linearGradient id="cpBgGrad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8B5CF6" />
            <stop offset="0.55" stopColor="#6D28D9" />
            <stop offset="1" stopColor="#3B0764" />
          </linearGradient>
          <linearGradient id="cpRimGrad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#A78BFA" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="cpPrismFacet" x1="18" y1="8.5" x2="18" y2="23.5" gradientUnits="userSpaceOnUse">
            <stop stopColor="#F5F3FF" />
            <stop offset="1" stopColor="#C4B5FD" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
      {showWordmark ? (
        <span className="font-semibold tracking-tight text-[17px] leading-none text-[var(--cf-text)]">
          Crown<span className="text-[#7C3AED] dark:text-[#A78BFA]">Prism</span>
        </span>
      ) : null}
    </span>
  );
}
