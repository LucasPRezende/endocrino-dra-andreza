import React from "react";

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = "h-9 w-9" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="64" height="64" rx="16" fill="#512462" />
      <path
        d="M32 16v32M16 32h32"
        stroke="#10B981"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}
