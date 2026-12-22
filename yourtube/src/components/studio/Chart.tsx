import { useId } from "react";

interface Point {
  label: string;
  value: number;
}

interface Props {
  title: string;
  points: Point[];
  /** How a value is written in the tooltip and the text version. */
  format?: (value: number) => string;
  height?: number;
}

/** A bar chart in SVG. The same numbers are in a table for screen readers. */
export default function Chart({ title, points, format = (n) => n.toLocaleString(), height = 160 }: Props) {
  const id = useId();
  const max = Math.max(1, ...points.map((p) => p.value));
  const width = 600;
  const gap = points.length > 60 ? 0 : 2;
  const step = width / Math.max(1, points.length);
  const total = points.reduce((all, p) => all + p.value, 0);

  return (
    <figure className="space-y-2">
      <svg role="img" aria-labelledby={id} viewBox={`0 0 ${width} ${height}`} className="h-auto w-full text-blue-500" preserveAspectRatio="none">
        <title id={id}>{`${title}: ${format(total)} in total over ${points.length} days`}</title>
        {[0.25, 0.5, 0.75, 1].map((fraction) => (
          <line key={fraction} x1="0" x2={width} y1={height - fraction * (height - 4)} y2={height - fraction * (height - 4)} stroke="currentColor" className="text-border" strokeWidth="0.5" strokeDasharray="3 3" />
        ))}
        {points.map((p, i) => {
          const h = p.value === 0 ? 0 : Math.max(2, (p.value / max) * (height - 4));
          return (
            <rect key={p.label} x={i * step + gap / 2} y={height - h} width={Math.max(1, step - gap)} height={h} fill="currentColor" rx="1">
              <title>{`${p.label}: ${format(p.value)}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted-foreground">
        <span>{points[0]?.label}</span>
        <span>Highest day: {format(max === 1 && total === 0 ? 0 : max)}</span>
        <span>{points.at(-1)?.label}</span>
      </figcaption>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.label}>
              <th scope="row">{p.label}</th>
              <td>{format(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
