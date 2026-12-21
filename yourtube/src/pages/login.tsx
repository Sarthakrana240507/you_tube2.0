import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import { AuthCard, Field, FormError } from "@/components/AuthCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { authApi, errorMessage } from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";

export default function Login() {
  const { user, signIn, signInWithGoogle, verifyOtp } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");

  // Only same-site paths are followed after signing in.
  const next = typeof router.query.next === "string" && /^\/(?![/\\])/.test(router.query.next) ? router.query.next : "/";

  const after = async (pending: { challenge: string } | null) => {
    if (pending) setChallenge(pending.challenge);
    else await router.push(next);
  };

  const byPassword = useSubmit(async () => after(await signIn(email, password)));
  const google = useSubmit(async () => after(await signInWithGoogle()));
  const otp = useSubmit(async () => {
    await verifyOtp(challenge!, code);
    await router.push(next);
  });

  const resend = async () => {
    try {
      await authApi.post("/resend-verification", { email });
      toast.success("Verification e-mail sent");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  if (user) {
    return (
      <AuthCard title="Sign in to YourTube">
        <p className="text-center text-sm text-muted-foreground">You are signed in as {user.email}.</p>
      </AuthCard>
    );
  }

  if (challenge) {
    return (
      <AuthCard title="Enter your code">
        <p className="text-sm text-muted-foreground">We e-mailed you a 6 digit code. It is valid for 10 minutes.</p>
        <form onSubmit={otp.submit} className="space-y-4">
          <Field id="code" label="Code" value={code} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus onChange={(e) => setCode(e.target.value)} />
          <FormError message={otp.error} />
          <Button type="submit" className="w-full" disabled={otp.busy}>{otp.busy ? "Checking..." : "Verify"}</Button>
        </form>
        <Button variant="link" className="w-full" onClick={() => { setChallenge(null); setCode(""); }}>Start again</Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Sign in to YourTube">
      <form onSubmit={byPassword.submit} className="space-y-4">
        <Field id="email" label="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <FormError message={byPassword.error || google.error} />
        {byPassword.code === "EMAIL_NOT_VERIFIED" && (
          <Button type="button" variant="link" className="h-auto p-0" onClick={resend}>Send the verification e-mail again</Button>
        )}
        <Button type="submit" className="w-full" disabled={byPassword.busy}>{byPassword.busy ? "Signing in..." : "Sign in"}</Button>
      </form>
      <Button variant="outline" className="w-full" onClick={() => google.submit()} disabled={google.busy}>
        <img src="https://www.gstatic.com/images/branding/product/2x/googleg_48dp.png" alt="" className="h-5 w-5" />
        {google.busy ? "Signing in..." : "Sign in with Google"}
      </Button>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-blue-500 hover:underline">Forgot password?</Link>
        <Link href="/register" className="text-blue-500 hover:underline">Create account</Link>
      </div>
    </AuthCard>
  );
}
