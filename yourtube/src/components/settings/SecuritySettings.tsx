import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Field, FormError, PASSWORD_HINT } from "@/components/AuthCard";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { authApi, errorMessage } from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";
import { timeAgo } from "@/lib/video";

interface Account {
  providers: { password: boolean; google: boolean };
  sessions: { _id: string; userAgent: string; lastUsedAt: string; current: boolean }[];
}

/** A short device name from the browser's description. */
function deviceName(agent: string) {
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser";
  const system = /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Mac OS/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : "unknown system";
  return `${browser} on ${system}`;
}

export default function SecuritySettings() {
  const { clearSession } = useAuth();
  const router = useRouter();
  const [account, setAccount] = useState<{ data?: Account; error?: string }>({});
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");

  const load = useCallback(
    () =>
      authApi
        .get<Account>("/account")
        .then(({ data }) => setAccount({ data }))
        .catch((error) => setAccount({ error: errorMessage(error) })),
    []
  );

  // Loaded once here, and again after every change below.
  useEffect(() => {
    load();
  }, [load]);

  const change = useSubmit(async () => {
    await authApi.post("/change-password", { currentPassword: current || undefined, password });
    setCurrent("");
    setPassword("");
    toast.success("Password saved. Other devices were signed out.");
    await load();
  });

  const revoke = async (id: string) => {
    try {
      await authApi.delete(`/sessions/${id}`);
      await load();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const signOutEverywhere = async () => {
    try {
      await authApi.post("/logout-all");
      clearSession();
      await router.push("/login");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  if (account.error) return <ErrorState message={account.error} onRetry={load} />;
  if (!account.data) return <Spinner />;
  const { providers, sessions } = account.data;

  return (
    <>
      <section aria-labelledby="password-heading" className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="password-heading" className="text-lg font-semibold">Password and sign-in</h2>
        <p className="text-sm text-muted-foreground">
          Connected: {[providers.password && "E-mail and password", providers.google && "Google"].filter(Boolean).join(", ")}
        </p>
        <form onSubmit={change.submit} className="max-w-sm space-y-4">
          {providers.password && (
            <Field id="current-password" label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          )}
          <Field id="new-password" label="New password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>
          <FormError message={change.error} />
          <Button type="submit" disabled={change.busy}>{providers.password ? "Change password" : "Set password"}</Button>
        </form>
      </section>

      <section aria-labelledby="devices-heading" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="devices-heading" className="text-lg font-semibold">Signed-in devices</h2>
        <ul className="divide-y">
          {sessions.map((session) => (
            <li key={session._id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div>
                <p className="font-medium">{deviceName(session.userAgent)}</p>
                <p className="text-muted-foreground">Active {timeAgo(session.lastUsedAt)}</p>
              </div>
              {session.current ? (
                <span className="text-muted-foreground">This device</span>
              ) : (
                <Button variant="outline" size="sm" onClick={() => revoke(session._id)}>Sign out</Button>
              )}
            </li>
          ))}
        </ul>
        <Button variant="destructive" onClick={signOutEverywhere}>Sign out everywhere</Button>
      </section>
    </>
  );
}
