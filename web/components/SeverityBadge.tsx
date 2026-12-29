import type { RiskSeverity } from "@solguard/sdk";

interface SeverityStyle {
  badge: string;
  dot: string;
  bar: string;
}

const SEVERITY_STYLES: Record<RiskSeverity, SeverityStyle> = {
  Safe: {
    badge: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
    dot: "bg-emerald-400",
    bar: "bg-emerald-400",
  },
  Caution: {
    badge: "border-amber-400/40 bg-amber-400/10 text-amber-300",
    dot: "bg-amber-400",
    bar: "bg-amber-400",
  },
  CriticalBlock: {
    badge: "border-red-500/50 bg-red-500/10 text-red-300",
    dot: "bg-red-500",
    bar: "bg-red-500",
  },
};

export function severityBarClass(severity: RiskSeverity): string {
  return SEVERITY_STYLES[severity].bar;
}

export function SeverityBadge({ severity }: { severity: RiskSeverity }) {
  const style = SEVERITY_STYLES[severity];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold tracking-wide ${style.badge}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
        aria-hidden="true"
      />
      {severity}
    </span>
  );
}
