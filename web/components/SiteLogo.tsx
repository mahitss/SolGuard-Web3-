'use client';

export function SiteLogo() {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#0f172a] h-7 w-7 sm:h-8 sm:w-8"
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-[58%] w-[58%] text-white">
        <rect width="32" height="32" rx="7" fill="#0f172a" />
        <path
          d="M16 5.5l8.25 3.3v5.5c0 4.9-3.1 8.35-8.25 10.95-5.15-2.6-8.25-6.05-8.25-10.95v-5.5L16 5.5z"
          fill="none"
          stroke="#ffffff"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
        <path
          d="M12.2 16.1l2.5 2.5 5-5.1"
          fill="none"
          stroke="#ffffff"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </span>
  );
}

export default SiteLogo;
