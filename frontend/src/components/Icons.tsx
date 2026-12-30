interface IconProps {
  className?: string;
}

const base = (d: string, className = "h-4 w-4") => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

export const IconDashboard = ({ className }: IconProps) => (
  <svg className={className ?? "h-4 w-4"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="9" rx="1.5" />
    <rect x="14" y="3" width="7" height="5" rx="1.5" />
    <rect x="14" y="12" width="7" height="9" rx="1.5" />
    <rect x="3" y="16" width="7" height="5" rx="1.5" />
  </svg>
);

export const IconUpload = ({ className }: IconProps) =>
  base("M12 3v12m0-12 4 4m-4-4L8 7M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2", className);

export const IconInbox = ({ className }: IconProps) =>
  base("M22 12h-6l-2 3h-4l-2-3H2m2-5h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z", className);

export const IconSliders = ({ className }: IconProps) => (
  <svg className={className ?? "h-4 w-4"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="2" y1="14" x2="6" y2="14" />
    <line x1="10" y1="8" x2="14" y2="8" />
    <line x1="18" y1="16" x2="22" y2="16" />
  </svg>
);

export const IconBuilding = ({ className }: IconProps) =>
  base("M3 21h18M5 21V7l7-4 7 4v14M9 11h1m4 0h1M9 15h1m4 0h1m-4 6v-3h2v3", className);

export const IconCheck = ({ className }: IconProps) => base("m5 13 4 4L19 7", className);
export const IconAlert = ({ className }: IconProps) =>
  base("M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z", className);
export const IconShield = ({ className }: IconProps) =>
  base("M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Zm-3-9 2 2 4-4", className);
export const IconShieldAlert = ({ className }: IconProps) =>
  base("M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Zm0-13v4m0 4h.01", className);
export const IconX = ({ className }: IconProps) => base("M18 6 6 18M6 6l12 12", className);
export const IconSearch = ({ className }: IconProps) =>
  base("M21 21l-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z", className);
export const IconRefresh = ({ className }: IconProps) =>
  base("M3 12a9 9 0 0 1 15-6.7L21 8m0-5v5h-5m5 4a9 9 0 0 1-15 6.7L3 16m0 5v-5h5", className);
export const IconArrowRight = ({ className }: IconProps) => base("M5 12h14m-6-6 6 6-6 6", className);
export const IconArrowLeft = ({ className }: IconProps) => base("M19 12H5m6 6-6-6 6-6", className);
export const IconFileText = ({ className }: IconProps) =>
  base("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Zm0 0v6h6M8 13h8m-8 4h5", className);
export const IconMail = ({ className }: IconProps) =>
  base("M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2 8 6 8-6", className);
export const IconClock = ({ className }: IconProps) => base("M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z", className);
export const IconSpark = ({ className }: IconProps) =>
  base("m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3Z", className);
export const IconMenu = ({ className }: IconProps) => base("M4 6h16M4 12h16M4 18h16", className);
export const IconLock = ({ className }: IconProps) =>
  base("M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm3 0V7a4 4 0 0 1 8 0v4", className);
export const IconChevronDown = ({ className }: IconProps) => base("m6 9 6 6 6-6", className);
export const IconPlus = ({ className }: IconProps) => base("M12 5v14M5 12h14", className);
export const IconPlay = ({ className }: IconProps) => (
  <svg className={className ?? "h-4 w-4"} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86a1 1 0 0 0-1.5.86Z" />
  </svg>
);
export const IconCopy = ({ className }: IconProps) =>
  base("M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2Zm-4 6H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1", className);
export const IconDatabase = ({ className }: IconProps) => (
  <svg className={className ?? "h-4 w-4"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
  </svg>
);
export const IconZap = ({ className }: IconProps) => base("M13 2 3 14h9l-1 8 10-12h-9l1-8Z", className);
export const IconTrendingUp = ({ className }: IconProps) => base("m22 7-8.5 8.5-5-5L2 17m20-10h-6m6 0v6", className);
export const IconQuestion = ({ className }: IconProps) =>
  base("M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m.08 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z", className);
export const IconExternalLink = ({ className }: IconProps) =>
  base("M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6m4-3h6v6m-11 5L21 3", className);
export const IconZoomIn = ({ className }: IconProps) =>
  base("M21 21l-4.35-4.35M11 8v6m-3-3h6m6 0a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z", className);
export const IconZoomOut = ({ className }: IconProps) =>
  base("M21 21l-4.35-4.35M8 11h6m6 0a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z", className);

export function MeridianLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#433D75" />
      <path d="M10 24V12l5.5 7 5.5-7v12" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26.5" cy="23" r="3" fill="#B5B1D8" />
    </svg>
  );
}
