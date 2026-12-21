import { Check } from "lucide-react";
import { useRouter } from "next/router";
import Script from "next/script";
import { useState } from "react";
import { toast } from "sonner";
import RequireAuth from "@/components/RequireAuth";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import type { User } from "@/types";

const plans = [
  { name: "Bronze", price: 10, limit: "7 minutes" },
  { name: "Silver", price: 50, limit: "10 minutes" },
  { name: "Gold", price: 100, limit: "unlimited time" },
];

interface PaymentProof {
  paymentId: string;
  orderId?: string;
  signature?: string;
}

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open(): void };
  }
}

function Plans({ user }: { user: User }) {
  const { setUser } = useAuth();
  const router = useRouter();
  const config = useApi<{ razorpayConfigured: boolean; testPaymentsAllowed: boolean }>("/payments/config");
  const [busy, setBusy] = useState<string | null>(null);

  if (config.loading) return <Spinner />;
  if (config.error || !config.data) return <ErrorState message={config.error ?? "Unavailable"} onRetry={config.reload} />;
  const { razorpayConfigured, testPaymentsAllowed } = config.data;

  const upgrade = async (plan: string, amount: number, proof: PaymentProof) => {
    setBusy(plan);
    try {
      const { data } = await api.post<{ plan: User["plan"]; emailSent: boolean; emailMessage: string }>(
        "/payments/upgrade",
        { amount, ...proof }
      );
      setUser({ ...user, isPremium: true, plan: data.plan });
      toast.success(`${plan} plan activated`, {
        description: data.emailSent ? `Invoice sent to ${user.email}` : `Invoice not sent: ${data.emailMessage}`,
      });
      router.push("/");
    } catch (error) {
      toast.error("Upgrade failed", { description: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const pay = async (plan: string, amount: number) => {
    if (!window.Razorpay) return toast.error("The payment window is still loading. Try again.");
    setBusy(plan);
    try {
      const { data: order } = await api.post<{ id: string; amount: number; currency: string }>("/payments/order", { amount });
      new window.Razorpay({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY,
        amount: order.amount,
        currency: order.currency,
        order_id: order.id,
        name: `YourTube ${plan}`,
        description: `Upgrade to ${plan} plan`,
        prefill: { name: user.name, email: user.email },
        theme: { color: "#df0000" },
        handler: (r: RazorpayResponse) =>
          upgrade(plan, amount, {
            paymentId: r.razorpay_payment_id,
            orderId: r.razorpay_order_id,
            signature: r.razorpay_signature,
          }),
      }).open();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const canPay = razorpayConfigured && Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY);

  return (
    <>
      {!canPay && (
        <p className="mb-6 rounded-lg border p-3 text-center text-sm text-muted-foreground">
          Online payment is not configured on this installation.
        </p>
      )}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {plans.map((plan) => (
          <div key={plan.name} className={`flex flex-col rounded-2xl border bg-card p-6 ${user.plan === plan.name ? "border-foreground" : ""}`}>
            <h2 className="text-2xl font-bold">{plan.name}</h2>
            {user.plan === plan.name && <p className="text-xs font-semibold uppercase">Current plan</p>}
            <p className="my-4 text-3xl font-bold">
              ₹{plan.price} <span className="text-sm font-normal text-muted-foreground">one-time</span>
            </p>
            <ul className="mb-6 flex-1 space-y-2 text-sm">
              <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Watch {plan.limit} per video</li>
              <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Unlimited downloads</li>
              <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> E-mail invoice</li>
            </ul>
            <div className="space-y-2">
              <Button className="w-full" disabled={!canPay || busy !== null} onClick={() => pay(plan.name, plan.price)}>
                {busy === plan.name ? "Processing..." : "Pay with Razorpay"}
              </Button>
              {testPaymentsAllowed && (
                <Button variant="outline" className="w-full" disabled={busy !== null} onClick={() => upgrade(plan.name, plan.price, { paymentId: `mock_${Date.now()}` })}>
                  Simulate payment (development)
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export default function PremiumPage() {
  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <h1 className="text-center text-3xl font-extrabold">Choose your plan</h1>
      <p className="mb-8 mt-2 text-center text-sm text-muted-foreground">The Free plan allows 5 minutes of watch time per video.</p>
      <RequireAuth>{(user) => <Plans user={user} />}</RequireAuth>
    </div>
  );
}
