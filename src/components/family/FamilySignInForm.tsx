"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { reasonOf, sendJson } from "@/components/auth/postJson";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { TextField } from "@/components/ui/TextField";

export function FamilySignInForm({ school }: { school: string }) {
  const [admissionNo, setAdmissionNo] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!admissionNo.trim() || !code.trim()) return setProblem("Enter the admission number and the access code.");
    setBusy(true);
    setProblem(null);
    const reply = await sendJson("/api/v1/auth/family", "POST", { school, admissionNo: admissionNo.trim(), code: code.trim() });
    if (reply.ok) {
      // A full load, so nothing of an earlier sign-in on this device stays on screen.
      window.location.assign("/dashboard");
      return;
    }
    setBusy(false);
    setProblem(reasonOf(reply, "Signing in didn't work. Please try again."));
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-fg">Family sign-in</h1>
        <p className="mt-1 text-sm text-fg-muted">
          Use the admission number of your child, or your own, with the access code the school gave you.
        </p>
      </div>
      <form className="space-y-4" noValidate onSubmit={submit}>
        <TextField
          label="Admission number"
          value={admissionNo}
          maxLength={60}
          autoComplete="username"
          autoCapitalize="characters"
          onChange={(e) => setAdmissionNo(e.target.value)}
        />
        <PasswordField
          what="code"
          label="Access code"
          value={code}
          maxLength={20}
          autoComplete="off"
          hint="Eight letters and numbers, as printed"
          onChange={(e) => setCode(e.target.value)}
        />
        {problem && <Alert variant="error">{problem}</Alert>}
        <Button type="submit" variant="primary" className="w-full" loading={busy}>
          Sign in
        </Button>
      </form>
      <p className="text-sm text-fg-muted">
        Have an e-mail address with the school?{" "}
        <Link href="/login" className="inline-block py-1 font-semibold text-brand-fg underline underline-offset-2">
          Sign in here
        </Link>
      </p>
    </div>
  );
}
