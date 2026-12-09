"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup } from "@/app/actions/auth";
import { Submit } from "@/components/client";

export function LoginForm() {
  const [state, action] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</div>}
      <label className="block"><span className="label">Email</span><input name="email" type="email" required className="input" autoComplete="email" /></label>
      <label className="block"><span className="label">Password</span><input name="password" type="password" required className="input" autoComplete="current-password" /></label>
      <Submit className="btn-primary w-full" pendingText="Login ho raha hai…">Login</Submit>
      <p className="text-center text-sm text-slate-500">Naya account? <Link href="/signup" className="font-medium text-brand-700">14 din free trial</Link></p>
    </form>
  );
}

export function SignupForm() {
  const [state, action] = useActionState(signup, undefined);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</div>}
      <label className="block"><span className="label">Agency / company ka naam</span><input name="agencyName" required className="input" placeholder="e.g. Al-Noor Estate & Builders" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="label">Business type</span>
          <select name="type" className="input">
            <option value="AGENCY">Estate agency</option>
            <option value="SOLO">Solo dealer</option>
            <option value="DEVELOPER">Builder / developer</option>
            <option value="SOCIETY">Housing society</option>
          </select>
        </label>
        <label className="block"><span className="label">City</span>
          <select name="city" className="input">
            {["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Gujranwala", "Sialkot", "Quetta"].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <label className="block"><span className="label">Aapka naam</span><input name="name" required className="input" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="label">Email</span><input name="email" type="email" required className="input" /></label>
        <label className="block"><span className="label">Mobile</span><input name="phone" required className="input" placeholder="03xx-xxxxxxx" /></label>
      </div>
      <label className="block"><span className="label">Password (8+ characters)</span><input name="password" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
      <Submit className="btn-primary w-full" pendingText="Account ban raha hai…">Free trial shuru karein</Submit>
      <p className="text-center text-sm text-slate-500">Pehle se account hai? <Link href="/login" className="font-medium text-brand-700">Login</Link></p>
    </form>
  );
}
