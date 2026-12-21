import Link from "next/link";
import { useRouter } from "next/router";
import { Lock } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { useAuth } from "@/lib/AuthContext";
import type { User } from "@/types";
import { EmptyState, Spinner } from "./states";
import { Button } from "./ui/button";

/** Shows its content only to signed-in users. */
export default function RequireAuth({ children }: { children: (user: User) => ReactNode }) {
  const { user, ready } = useAuth();
  const router = useRouter();

  if (!ready) return <Spinner />;
  if (!user) {
    return (
      <EmptyState icon={Lock} title="Sign in required" text="Sign in to see this page.">
        <Button asChild>
          <Link href={`/login?next=${encodeURIComponent(router.asPath)}`}>Sign in</Link>
        </Button>
      </EmptyState>
    );
  }
  // The key discards one account's data if another signs in on the same page.
  return <Fragment key={user._id}>{children(user)}</Fragment>;
}
