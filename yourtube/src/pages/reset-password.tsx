import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { AuthCard, Field, FormError, PASSWORD_HINT } from "@/components/AuthCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { authApi } from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";

export default function ResetPassword() {
  const { query } = useRouter();
  const { clearSession } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);

  const { submit, busy, error } = useSubmit(async () => {
    if (password !== confirm) throw new Error("The passwords do not match");
    await authApi.post("/reset-password", { token: query.token, password });
    clearSession(); // the server has signed out every device
    setDone(true);
  });

  return (
    <AuthCard title="Choose a new password">
      {done ? (
        <>
          <p className="text-sm">Your password was changed.</p>
          <Button asChild className="w-full"><Link href="/login">Sign in</Link></Button>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field id="password" label="New password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>
          <Field id="confirm" label="Confirm new password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <FormError message={error} />
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Saving..." : "Change password"}</Button>
        </form>
      )}
    </AuthCard>
  );
}
