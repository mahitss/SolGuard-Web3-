export function SiteLogo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[0.6rem] bg-[#0b1220] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-[72%] w-[72%]">
        <path
          d="M16 4.8l8.4 3.3v5.6c0 5-3.15 8.5-8.4 11.2-5.25-2.7-8.4-6.2-8.4-11.2V8.1L16 4.8z"
          stroke="#7dd3fc"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M12.2 16.1l2.5 2.5 5-5.1"
          stroke="#ffffff"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default SiteLogo;
