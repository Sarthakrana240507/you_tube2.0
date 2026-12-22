import { ArrowLeft, Menu, Search, User as UserIcon, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/lib/AuthContext";
import { assetUrl } from "@/lib/config";
import { cn } from "@/lib/utils";
import Channeldialogue from "./channeldialogue";
import NotificationBell from "./NotificationBell";
import ThemeMenu from "./ThemeMenu";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Input } from "./ui/input";

function SearchForm({ initial, className, autoFocus, onDone }: { initial: string; className?: string; autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState(initial);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    onDone?.();
  };

  return (
    <form role="search" onSubmit={submit} className={cn("flex min-w-0 flex-1", className)}>
      <Input
        type="search"
        aria-label="Search"
        placeholder="Search"
        value={query}
        autoFocus={autoFocus}
        maxLength={100}
        onChange={(e) => setQuery(e.target.value)}
        className="rounded-l-full"
      />
      <Button type="submit" variant="secondary" aria-label="Submit search" className="rounded-l-none rounded-r-full border border-l-0 px-5">
        <Search className="h-5 w-5" />
      </Button>
    </form>
  );
}

export default function Header({ onMenu }: { onMenu?: () => void }) {
  const { user, ready, logout } = useAuth();
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const q = typeof router.query.q === "string" ? router.query.q : "";

  const openStudio = () => (user?.channelname ? router.push(`/channel/${user._id}`) : setDialogOpen(true));

  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-2 border-b bg-background px-2 sm:px-4">
      {mobileSearch ? (
        <>
          <Button variant="ghost" size="icon" aria-label="Close search" onClick={() => setMobileSearch(false)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <SearchForm key={q} initial={q} autoFocus onDone={() => setMobileSearch(false)} />
        </>
      ) : (
        <>
          <div className="flex items-center gap-1 sm:gap-3">
            {onMenu && (
              <Button variant="ghost" size="icon" aria-label="Toggle menu" onClick={onMenu}>
                <Menu className="h-6 w-6" />
              </Button>
            )}
            <Link href="/" className="flex items-center gap-1">
              <span className="rounded bg-red-600 p-1">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="white" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
              <span className="text-lg font-semibold tracking-tight">YourTube</span>
              <span className="ml-0.5 hidden text-xs text-muted-foreground sm:inline">IN</span>
            </Link>
          </div>

          <SearchForm key={q} initial={q} className="mx-4 hidden max-w-2xl md:flex" />

          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Search" className="md:hidden" onClick={() => setMobileSearch(true)}>
              <Search className="h-5 w-5" />
            </Button>
            <ThemeMenu />
            {!ready ? null : user ? (
              <>
                <Button variant="ghost" size="icon" aria-label="Upload video" onClick={openStudio}>
                  <Video className="h-5 w-5" />
                </Button>
                <NotificationBell />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" aria-label="Account menu" className="h-8 w-8 rounded-full p-0">
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={assetUrl(user.image)} alt="" />
                        <AvatarFallback>{user.name?.[0] || "U"}</AvatarFallback>
                      </Avatar>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-64" align="end">
                    <div className="border-b p-3">
                      <p className="truncate text-sm font-semibold">{user.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                    </div>
                    <DropdownMenuItem onClick={openStudio}>
                      {user.channelname ? "Your channel" : "Create channel"}
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/notifications">Notifications</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/settings">Settings</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/premium">Get Premium</Link></DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={logout} className="text-red-500">Sign out</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <Button variant="outline" asChild>
                <Link href="/login">
                  <UserIcon className="h-4 w-4" />
                  <span className="hidden sm:inline">Sign in</span>
                </Link>
              </Button>
            )}
          </div>
        </>
      )}
      <Channeldialogue isopen={dialogOpen} onclose={() => setDialogOpen(false)} mode="create" />
    </header>
  );
}
