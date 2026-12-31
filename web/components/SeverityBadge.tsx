import type { RiskSeverity } from "@solguard/sdk";

interface SeverityStyle {
  badge: string;
  dot: string;
  bar: string;
  banner: string;
}

const SEVERITY_STYLES: Record<RiskSeverity, SeverityStyle> = {
  Safe: {
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
    dot: "bg-emerald-600",
    bar: "bg-emerald-600",
    banner: "border-emerald-200 bg-emerald-50/70",
  },
  Caution: {
    badge: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
    banner: "border-amber-200 bg-amber-50/70",
  },
  CriticalBlock: {
    badge: "border-red-200 bg-red-50 text-red-800",
    dot: "bg-red-600",
    bar: "bg-red-600",
    banner: "border-red-200 bg-red-50/70",
  },
};

export function severityBarClass(severity: RiskSeverity): string {
  return SEVERITY_STYLES[severity].bar;
}

export function severityBannerClass(severity: RiskSeverity): string {
  return SEVERITY_STYLES[severity].banner;
}

export function SeverityBadge({ severity }: { severity: RiskSeverity }) {
  const style = SEVERITY_STYLES[severity];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xl font-semibold tracking-[-0.02em] sm:text-2xl ${style.badge}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${style.dot}`}
        aria-hidden="true"
      />
      {severity}
    </span>
  );
}
