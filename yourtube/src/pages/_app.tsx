import "@/styles/globals.css";
import type { AppProps } from "next/app";
import Head from "next/head";
import { useRouter } from "next/router";
import { ThemeProvider } from "next-themes";
import { useEffect, useState, type ReactNode } from "react";
import Header from "@/components/Header";
import Sidebar from "@/components/Sidebar";
import { Toaster } from "@/components/ui/sonner";
import { UserProvider } from "@/lib/AuthContext";
import { NotificationProvider } from "@/lib/NotificationContext";
import { trackNavigation } from "@/lib/navigation";
import { useStorage, writeStorage } from "@/lib/storage";

function Layout({ children }: { children: ReactNode }) {
  const router = useRouter();
  useEffect(() => trackNavigation(router), [router]);
  const collapsed = useStorage("sidebar-collapsed") === "1";
  // Remembering the path closes the mobile menu on any navigation.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const mobileOpen = openedAt === router.asPath;
  // Creator Studio has its own menu in place of the side menu.
  const inStudio = router.pathname.startsWith("/studio");

  const toggleMenu = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      writeStorage("sidebar-collapsed", collapsed ? null : "1");
    } else {
      setOpenedAt(mobileOpen ? null : router.asPath);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header onMenu={inStudio ? undefined : toggleMenu} />
      <div className="flex pt-14">
        {!inStudio && <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onClose={() => setOpenedAt(null)} />}
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

export default function App({ Component, pageProps }: AppProps) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <UserProvider>
        <Head>
          <title>YourTube</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </Head>
        <NotificationProvider>
          <Layout>
            <Component {...pageProps} />
          </Layout>
        </NotificationProvider>
        <Toaster />
      </UserProvider>
    </ThemeProvider>
  );
}
