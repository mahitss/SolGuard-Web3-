export function SiteLogo({
  className = "h-7 w-7 sm:h-8 sm:w-8",
}: {
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-[#111111] ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[58%] w-[58%] text-white"
      >
        <path
          d="M12 3.25l7.25 2.9v5.1c0 4.35-2.8 7.35-7.25 9.6-4.45-2.25-7.25-5.25-7.25-9.6v-5.1L12 3.25z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M8.9 12.15l2.05 2.05 4.15-4.25"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
