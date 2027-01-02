import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page Not Found — SolGuard",
  description: "The page you are looking for does not exist.",
};

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-6 py-12 text-center">
      <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Page not found
      </h1>
      <p className="mt-2 text-[14px] leading-7 text-[#52525b]">
        The page you are looking for does not exist.
      </p>
      <a
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-[#e4e4e7] bg-[#ffffff] px-4 py-2 text-[14px] font-medium text-[#111111] transition-colors hover:bg-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
      >
        Go home
      </a>
    </main>
  );
}
