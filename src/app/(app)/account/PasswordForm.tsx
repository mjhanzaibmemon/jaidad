"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/actions/auth";
import { Submit } from "@/components/client";

export function PasswordForm() {
  const [state, action] = useActionState(changePassword, undefined);
  return (
    <form action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">Password badlein</h2>
      {state?.error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</div>}
      {state?.ok && <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.ok}</div>}
      <label className="block"><span className="label">Purana password</span><input name="current" type="password" required className="input" autoComplete="current-password" /></label>
      <label className="block"><span className="label">Naya password (8+)</span><input name="next" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
      <label className="block"><span className="label">Naya password dobara</span><input name="confirm" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
      <Submit className="btn-primary w-full">Save</Submit>
    </form>
  );
}
