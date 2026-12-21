import { BadgeCheck } from "lucide-react";

export default function VerifiedBadge({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <span role="img" aria-label="Verified channel" title="Verified channel" className="inline-flex shrink-0 align-middle">
      <BadgeCheck className={className} aria-hidden="true" />
    </span>
  );
}
