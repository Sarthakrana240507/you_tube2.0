import { BarChart3, Clapperboard, Home, LayoutDashboard, MessageSquare, Palette, User as UserIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import type { ReactNode } from "react";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

const NAV = [
  { href: "/studio", label: "Dashboard", icon: LayoutDashboard },
  { href: "/studio/content", label: "Content", icon: Clapperboard },
  { href: "/studio/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/studio/comments", label: "Community", icon: MessageSquare },
  { href: "/studio/customization", label: "Customization", icon: Palette },
];

/** Creator Studio: its own menu beside every page of it, for signed-in people with a channel. */
export default function StudioPage({ title, children, wide, noChannelOk }: { title: string; children: (user: User) => ReactNode; wide?: boolean; noChannelOk?: boolean }) {
  const router = useRouter();
  const { user } = useAuth();
  const path = router.pathname;
  // A video's own page belongs to Content.
  const current = NAV.filter(({ href }) => (href === "/studio" ? path === href : path.startsWith(href))).at(-1)?.href ?? (path.startsWith("/studio/[") ? "/studio/content" : "");

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col lg:flex-row">
      <nav aria-label="Creator Studio" className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 lg:w-56 lg:flex-col lg:border-b-0 lg:border-r lg:p-3">
        <p className="hidden px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground lg:block">Creator Studio</p>
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={current === href ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-secondary", current === href && "bg-secondary font-semibold")}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        ))}
        {user?.channelname && (
          <Link href={`/channel/${user._id}`} className="flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-secondary lg:mt-4">
            <UserIcon className="h-4 w-4" /> Your channel
          </Link>
        )}
        <Link href="/" className="flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-secondary">
          <Home className="h-4 w-4" /> YourTube home
        </Link>
      </nav>
      <div className={cn("min-w-0 flex-1 space-y-6 p-4 md:p-6", wide ? "" : "max-w-6xl")}>
        <h1 className="text-2xl font-bold">{title}</h1>
        <RequireAuth>
          {(user) =>
            user.channelname || noChannelOk ? (
              children(user)
            ) : (
              <EmptyState icon={Clapperboard} title="Create a channel first" text="Studio is for channels. Give yours a name to begin.">
                <Button asChild><Link href="/settings">Create it in Settings</Link></Button>
              </EmptyState>
            )
          }
        </RequireAuth>
      </div>
    </div>
  );
}
