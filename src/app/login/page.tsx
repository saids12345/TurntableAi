"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { authDestination, authErrorMessage, EMAIL_COOLDOWN_MS, EMAIL_REQUEST_MESSAGE, NEW_PASSWORD_MIN } from "@/lib/authCustomerJourney";

type Mode = "signin" | "signup" | "resend" | "recover";
const labels: Record<Mode, string> = { signin: "Sign in", signup: "Create your account", resend: "Resend verification email", recover: "Reset your password" };
const descriptions: Record<Mode, string> = {
  signin: "Sign in with your email and password.",
  signup: "Create your account and verify your email before setting up your restaurant.",
  resend: "Request a new link to confirm your email address.",
  recover: "Request a secure link to choose a new password.",
};
export default function LoginPage() {
  const supabase = getSupabaseBrowserClient();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("mode");
    if (initial === "signup" || initial === "resend" || initial === "recover") setMode(initial);
    if (params.get("auth_error") === "callback") setErr("The sign-in or verification link could not be completed. Try signing in, requesting a new link, or continuing with Google.");
  }, []);
  useEffect(() => {
    if (!until) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [until]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  const emailOnly = mode === "resend" || mode === "recover";
  function changeMode(value: Mode) {
    if (busy.current) return;
    setMode(value); setPassword(""); setVisible(false); setMsg(""); setErr("");
  }
  function destination() { return authDestination(new URLSearchParams(window.location.search).get("redirect")); }
  function callback(path: string) { return `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(path)}`; }
  function begin() {
    if (busy.current) return false;
    busy.current = true; setSending(true); setErr(""); setMsg(""); return true;
  }
  function finish() { busy.current = false; setSending(false); }
  function cooldown() { const t = Date.now(); setNow(t); setUntil(t + EMAIL_COOLDOWN_MS); }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode !== "signin" && remaining > 0) return;
    if (!begin()) return;
    const address = email.trim();
    try {
      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error || !data.session) { setErr(authErrorMessage(error?.code, mode)); return; }
        window.location.assign(destination()); return;
      }
      if (mode === "signup") {
        if (password.length < NEW_PASSWORD_MIN) { setErr("Use at least 8 characters."); return; }
        cooldown();
        const { data, error } = await supabase.auth.signUp({ email: address, password,
          options: { emailRedirectTo: callback("/onboarding") } });
        if (error && !["user_already_exists", "email_exists"].includes(error.code ?? "")) {
          setErr(authErrorMessage(error.code, mode)); return;
        }
        if (data.session) { window.location.assign("/onboarding"); return; }
        setPassword(""); setMsg(EMAIL_REQUEST_MESSAGE); return;
      }
      cooldown();
      // Generic result for account existence or eligibility. Supabase enforces server-side rate limits.
      // Recovery relies on the coordinated email template, not an ordinary logged-in session.
      const result = mode === "resend"
        ? await supabase.auth.resend({ type: "signup", email: address, options: { emailRedirectTo: callback("/onboarding") } })
        : await supabase.auth.resetPasswordForEmail(address, { redirectTo: `${window.location.origin}/auth/callback?recovery=1` });
      if (result.error?.code === "over_email_send_rate_limit" || result.error?.code === "over_request_rate_limit") {
        setErr(authErrorMessage(result.error.code, mode)); return;
      }
      setMsg(EMAIL_REQUEST_MESSAGE);
    } catch { setErr(authErrorMessage(undefined, mode)); }
    finally { finish(); }
  }
  async function google() {
    if (!begin()) return;
    try {
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback(destination()) } });
      if (!error) return;
      setErr("Google sign-in could not start. Please try again.");
    } catch { setErr("Google sign-in could not start. Please try again."); }
    finish();
  }
  const secondary = "text-sm text-cyan-300 underline underline-offset-4 disabled:opacity-50";
  const input = "mt-1 w-full rounded-xl bg-neutral-900 border border-neutral-700 px-3 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300";
  return (
    <main className="min-h-[70vh] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-950 p-5 sm:p-6">
        <p className="text-xs uppercase tracking-widest text-cyan-300 mb-3">TurnTableAI</p>
        <h1 className="text-2xl font-semibold">{labels[mode]}</h1>
        <p className="text-sm text-neutral-400 mt-2 mb-6">{descriptions[mode]}</p>
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-neutral-800 bg-neutral-900/40 p-1">
          {(["signin", "signup"] as const).map(value => <button key={value} type="button" disabled={sending} aria-pressed={mode === value} onClick={() => changeMode(value)} className={`rounded-lg py-2 text-sm font-medium ${mode === value ? "bg-white text-black" : "text-neutral-200 hover:bg-neutral-800/60"}`}>{value === "signin" ? "Sign in" : "Sign up"}</button>)}
        </div>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm text-neutral-300">Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" disabled={sending} className={input}/></label>
          {!emailOnly && <div><label htmlFor="password" className="block text-sm text-neutral-300">Password</label><div className="flex gap-2 items-center"><input id="password" type={visible ? "text" : "password"} required value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? NEW_PASSWORD_MIN : undefined} maxLength={mode === "signup" ? 128 : undefined} disabled={sending} className={input}/><button type="button" aria-pressed={visible} aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="mt-1 px-2 text-sm text-neutral-300">{visible ? "Hide" : "Show"}</button></div>{mode === "signup" && <p className="mt-2 text-xs text-neutral-400">Use at least 8 characters.</p>}</div>}
          <button type="submit" disabled={sending || (mode !== "signin" && remaining > 0)} className="w-full rounded-xl bg-white text-black font-medium py-3 disabled:opacity-60">{sending ? "Working…" : mode !== "signin" && remaining > 0 ? `Try again in ${remaining}s` : mode === "signup" ? "Create account" : mode === "recover" ? "Send reset email" : mode === "resend" ? "Send verification email" : "Sign in"}</button>
        </form>
        {msg && <p role="status" className="text-emerald-300 mt-4 text-sm">{msg}</p>}
        {err && <p role="alert" className="text-red-300 mt-4 text-sm">{err}</p>}
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-3">
          {mode !== "recover" && <button type="button" disabled={sending} onClick={() => changeMode("recover")} className={secondary}>Forgot password?</button>}
          {mode !== "resend" && <button type="button" disabled={sending} onClick={() => changeMode("resend")} className={secondary}>Resend verification email</button>}
          {emailOnly && <button type="button" disabled={sending} onClick={() => changeMode("signin")} className={secondary}>Back to sign in</button>}
        </div>
        {!emailOnly && <><div className="my-5 h-px bg-neutral-800"/><button type="button" onClick={google} disabled={sending} className="w-full rounded-xl border border-neutral-700 py-3 hover:bg-neutral-900 disabled:opacity-60">Continue with Google</button></>}
        <p className="text-xs text-neutral-500 mt-6">By continuing, you agree to the <Link href="/terms" className="underline">Terms</Link> and acknowledge the <Link href="/privacy" className="underline">Privacy Policy</Link>.</p>
      </div>
    </main>
  );
}
