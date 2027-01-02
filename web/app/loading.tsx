export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[720px] px-6 py-12 flex flex-col items-center gap-4">
      <div className="flex h-8 w-8 flex-col items-center justify-center rounded-full border-4 border-[#e4e4e7] border-t-[#111111] animate-[spin_1s_linear_infinite]"></div>
      <p className="text-[13px] leading-6 text-[#52525b]">Loading…</p>
    </div>
  );
}
