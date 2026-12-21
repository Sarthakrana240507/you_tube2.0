import Link from "next/link";
import { useState } from "react";
import { AuthCard, Field, FormError } from "@/components/AuthCard";
import { Button } from "@/components/ui/button";
import { authApi } from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { submit, busy, error } = useSubmit(async () => {
    await authApi.post("/forgot-password", { email });
    setSent(true);
  });

  return (
    <AuthCard title="Reset your password">
      {sent ? (
        <p className="text-sm">If an account exists for {email}, a reset link is on its way. It is valid for one hour.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field id="email" label="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <FormError message={error} />
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Sending..." : "Send reset link"}</Button>
        </form>
      )}
      <p className="text-center text-sm"><Link href="/login" className="text-blue-500 hover:underline">Back to sign in</Link></p>
    </AuthCard>
  );
}
