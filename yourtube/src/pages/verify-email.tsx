import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { AuthCard, FormError } from "@/components/AuthCard";
import { Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { authApi, errorMessage } from "@/lib/axiosinstance";

export default function VerifyEmail() {
  const router = useRouter();
  const [state, setState] = useState<{ done: boolean; error: string }>({ done: false, error: "" });
  const sent = useRef(false);

  useEffect(() => {
    if (!router.isReady || sent.current) return;
    sent.current = true; // the link works only once
    authApi
      .post("/verify-email", { token: router.query.token })
      .then(() => setState({ done: true, error: "" }))
      .catch((error) => setState({ done: true, error: errorMessage(error) }));
  }, [router.isReady, router.query.token]);

  return (
    <AuthCard title="E-mail verification">
      {!state.done ? (
        <Spinner label="Verifying" />
      ) : (
        <>
          {state.error ? <FormError message={state.error} /> : <p className="text-sm">Your e-mail address is verified.</p>}
          <Button asChild className="w-full"><Link href="/login">Go to sign in</Link></Button>
        </>
      )}
    </AuthCard>
  );
}
