import Link from "next/link";
import { useState } from "react";
import { AuthCard, Field, FormError, PASSWORD_HINT } from "@/components/AuthCard";
import { Button } from "@/components/ui/button";
import { authApi } from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";

export default function Register() {
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [sent, setSent] = useState<{ email: string; verificationSent: boolean } | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const { submit, busy, error } = useSubmit(async () => {
    if (form.password !== form.confirm) throw new Error("The passwords do not match");
    const { confirm: _, ...body } = form;
    const { data } = await authApi.post<{ email: string; verificationSent: boolean }>("/register", body);
    setSent(data);
  });

  if (sent) {
    return (
      <AuthCard title="Check your e-mail">
        <p className="text-sm">
          {sent.verificationSent
            ? `We sent a verification link to ${sent.email}. Open it to finish creating your account.`
            : `Your account was created, but the e-mail to ${sent.email} could not be sent. Try "Send again" from the sign-in page.`}
        </p>
        <Button asChild className="w-full"><Link href="/login">Go to sign in</Link></Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Create your account">
      <form onSubmit={submit} className="space-y-4">
        <Field id="name" label="Name" autoComplete="name" required maxLength={100} value={form.name} onChange={set("name")} />
        <Field id="email" label="E-mail" type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
        <Field id="password" label="Password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />
        <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>
        <Field id="confirm" label="Confirm password" type="password" autoComplete="new-password" required value={form.confirm} onChange={set("confirm")} />
        <FormError message={error} />
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Creating..." : "Create account"}</Button>
      </form>
      <p className="text-center text-sm">
        Already registered? <Link href="/login" className="text-blue-500 hover:underline">Sign in</Link>
      </p>
    </AuthCard>
  );
}
