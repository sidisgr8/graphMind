import { cn } from "@/utils/helpers";

export function BrandMark({
  className,
  compact = false,
  inverted = false,
}: {
  className?: string;
  compact?: boolean;
  inverted?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect
          width="28"
          height="28"
          rx="6"
          fill={inverted ? "#153048" : "#1C3D5A"}
          stroke={inverted ? "#9AC0CE" : undefined}
          strokeOpacity={inverted ? 0.4 : undefined}
        />
        <line x1="8" y1="19" x2="14" y2="8.5" stroke="#9AC0CE" strokeWidth="1.35" />
        <line x1="14" y1="8.5" x2="20" y2="18.5" stroke="#9AC0CE" strokeWidth="1.35" />
        <line x1="8" y1="19" x2="20" y2="18.5" stroke="#9AC0CE" strokeWidth="1.35" />
        <circle cx="14" cy="8.5" r="2.5" fill="#FFFFFF" />
        <circle cx="8" cy="19" r="2.3" fill="#E8F1F4" />
        <circle cx="20" cy="18.5" r="2.3" fill="#5CB3B3" />
      </svg>
      {!compact && (
        <span
          className={cn(
            "font-serif text-[19px] font-semibold tracking-tight",
            inverted ? "text-surface" : "text-ink"
          )}
        >
          GraphMind
        </span>
      )}
    </span>
  );
}
