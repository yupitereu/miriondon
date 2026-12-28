import type { SVGProps } from 'react';

/**
 * Lucide 아이콘(24x24, currentColor stroke) 규격에 맞춘 금·은 현물 바(잉곳) 아이콘.
 */
export const GoldBarIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M9 5h6l1.5 5.5h-9L9 5Z" />
    <path d="M4.5 13.5H10l1.2 5.5H3l1.5-5.5Z" />
    <path d="M14 13.5h5.5l1.5 5.5h-8.2l1.2-5.5Z" />
  </svg>
);

export const SilverBarIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <path d="M7.5 8h9l3 5h-15l3-5Z" />
    <path d="M4.5 13 6 17h12l1.5-4" />
    <path d="M10 10.5h4" />
  </svg>
);
