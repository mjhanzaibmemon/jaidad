import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { LoginForm } from "../AuthForms";

export default async function LoginPage() {
  if (await getUser()) redirect("/dashboard");
  return (
    <>
      <h1 className="mb-1 text-lg font-bold">Login</h1>
      {process.env.DEMO_MODE === "1" && <p className="mb-4 text-sm text-slate-500">Demo: owner@demo.pk / demo1234</p>}
      <LoginForm />
    </>
  );
}
