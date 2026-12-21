import type { InputHTMLAttributes, ReactNode } from "react";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6">
        <h1 className="text-center text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, id, ...props }: { label: string; id: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  );
}

export function FormError({ message }: { message: string }) {
  return message ? <p role="alert" className="text-sm text-red-500">{message}</p> : null;
}

export const PASSWORD_HINT = "At least 8 characters, with a letter and a number.";
