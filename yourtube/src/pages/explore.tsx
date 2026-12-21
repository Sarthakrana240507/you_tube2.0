import { Cpu, Dumbbell, FlaskConical, Gamepad2, GraduationCap, Laugh, Leaf, Mic, Music, Newspaper, Plane, Radio, Shapes, Clapperboard, Wrench } from "lucide-react";
import Link from "next/link";
import { Spinner } from "@/components/states";
import VideoFeed from "@/components/VideoFeed";
import { useAuth } from "@/lib/AuthContext";
import { CATEGORIES } from "@/lib/categories";

const ICONS = {
  music: Music,
  gaming: Gamepad2,
  education: GraduationCap,
  technology: Cpu,
  entertainment: Clapperboard,
  sports: Dumbbell,
  news: Newspaper,
  comedy: Laugh,
  podcasts: Mic,
  science: FlaskConical,
  travel: Plane,
  lifestyle: Leaf,
  tutorials: Wrench,
  live: Radio,
  other: Shapes,
};

export default function ExplorePage() {
  const { ready } = useAuth();
  if (!ready) return <Spinner />;

  return (
    <div className="space-y-8 p-4 md:p-6">
      <section aria-labelledby="categories-heading">
        <h1 id="categories-heading" className="mb-4 text-2xl font-bold">Explore</h1>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {CATEGORIES.map(({ value, label }) => {
            const Icon = ICONS[value];
            return (
              <li key={value}>
                <Link href={`/?category=${value}`} className="flex items-center gap-3 rounded-lg bg-secondary px-4 py-3 text-sm font-medium hover:bg-secondary/70">
                  <Icon className="h-5 w-5 shrink-0" /> {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="trending-heading">
        <h2 id="trending-heading" className="mb-4 text-lg font-semibold">Trending now</h2>
        <VideoFeed url="/videos?sort=trending" />
      </section>
    </div>
  );
}
