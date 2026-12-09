import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { SignupForm } from "../AuthForms";

export default async function SignupPage() {
  if (await getUser()) redirect("/dashboard");
  return (
    <>
      <h1 className="mb-1 text-lg font-bold">14 din ka free trial</h1>
      <p className="mb-4 text-sm text-slate-500">Card ki zaroorat nahi. Aapka data aapka hai: kabhi bhi poora export.</p>
      <SignupForm />
    </>
  );
}
