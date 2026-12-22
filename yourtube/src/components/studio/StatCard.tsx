import { change } from "@/lib/format";

/** One number, with how it compares with the period before when that is known. */
export default function StatCard({ label, value, now, before, note }: { label: string; value: string; now?: number; before?: number; note?: string }) {
  const delta = now !== undefined && before !== undefined ? change(now, before) : null;
  const down = delta?.startsWith("-");
  return (
    <div className="rounded-lg border p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
      {delta && (
        <p className={`text-xs ${down ? "text-red-500" : "text-green-600"}`}>
          {delta} <span className="text-muted-foreground">vs the period before</span>
        </p>
      )}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
