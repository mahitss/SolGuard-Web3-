export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#070b16] text-slate-300"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
        <div
          className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-sky-300"
          aria-hidden="true"
        />
      </div>
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
        Loading SolGuard…
      </p>
    </div>
  );
}
