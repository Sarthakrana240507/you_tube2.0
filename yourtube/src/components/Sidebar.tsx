import { Clapperboard, Clock, Bell, Library, Users, Compass, Download, History, Home, ListVideo, PlusSquare, Settings, ThumbsUp, User, Youtube } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { cn } from "@/lib/utils";
import Channeldialogue from "./channeldialogue";

interface Props {
  collapsed: boolean;
  mobileOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ collapsed, mobileOpen, onClose }: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);

  const links = [
    { href: "/", label: "Home", icon: Home },
    { href: "/explore", label: "Explore", icon: Compass },
    ...(user ? [{ href: "/subscriptions", label: "Subscriptions", icon: Users }] : []),
    ...(user ? [{ href: "/library", label: "Library", icon: Library }] : []),
    { href: "/history", label: "History", icon: History },
    { href: "/playlists", label: "Playlists", icon: ListVideo },
    { href: "/watch-later", label: "Watch later", icon: Clock },
    { href: "/liked", label: "Liked videos", icon: ThumbsUp },
    { href: "/downloads", label: "Downloads", icon: Download },
    ...(user?.channelname
      ? [
          { href: `/channel/${user._id}`, label: "Your channel", icon: User },
          { href: "/studio", label: "Creator Studio", icon: Clapperboard },
        ]
      : []),
    { href: "/premium", label: "Premium", icon: Youtube },
    ...(user ? [{ href: "/notifications", label: "Notifications", icon: Bell }, { href: "/settings", label: "Settings", icon: Settings }] : []),
  ];

  const nav = (mini: boolean) => (
    <nav aria-label="Main" className="space-y-1 p-2">
      {links.map(({ href, label, icon: Icon }) => {
        const active = router.asPath.split("?")[0] === href;
        return (
          <Link
            key={href}
            href={href}
            onClick={onClose}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center rounded-lg text-sm transition-colors hover:bg-secondary",
              mini ? "flex-col gap-1 px-1 py-3 text-center text-[10px]" : "gap-4 px-3 py-2.5",
              active && "bg-secondary font-semibold"
            )}
          >
            <Icon className="h-5 w-5 shrink-0" />
            {label}
          </Link>
        );
      })}
      {user && !user.channelname && (
        <button
          onClick={() => setDialogOpen(true)}
          className={cn(
            "flex w-full items-center rounded-lg text-sm hover:bg-secondary",
            mini ? "flex-col gap-1 px-1 py-3 text-[10px]" : "gap-4 px-3 py-2.5"
          )}
        >
          <PlusSquare className="h-5 w-5 shrink-0" />
          Create channel
        </button>
      )}
    </nav>
  );

  return (
    <>
      <aside
        className={cn(
          "sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 overflow-y-auto border-r lg:block",
          collapsed ? "w-20" : "w-60"
        )}
      >
        {nav(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 top-14 z-30 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 h-full w-full bg-black/50" onClick={onClose} />
          <aside className="relative h-full w-64 overflow-y-auto border-r bg-background">{nav(false)}</aside>
        </div>
      )}

      <Channeldialogue isopen={dialogOpen} onclose={() => setDialogOpen(false)} mode="create" />
    </>
  );
}
