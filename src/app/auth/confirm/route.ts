import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { completeEmailAction, readEmailAction, type EmailAction } from "@/lib/authCustomerJourney";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "strict-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
function page(title: string, body: string, status = 200) {
  // Only constant markup or a token validated against a restrictive alphabet enters this document.
  // No application layout, analytics, external resources, or automatic token consumption.
  return new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | TurnTableAI</title><style>body{font:16px system-ui,sans-serif;background:#09090b;color:#fafafa;margin:0;padding:24px;line-height:1.6}main{max-width:460px;margin:10vh auto;border:1px solid #333;border-radius:20px;padding:28px}h1{line-height:1.2}p{color:#c8c8c8}a{color:#67e8f9}label{display:block;margin-top:16px}input,button{box-sizing:border-box;width:100%;padding:12px;border-radius:9px;font:inherit}input{background:#161616;color:white;border:1px solid #555}button{background:#fff;color:#111;border:0;font-weight:650;margin-top:20px;cursor:pointer}:focus-visible{outline:3px solid #67e8f9;outline-offset:3px}</style></head><body><main><strong>TurnTableAI</strong><h1>${title}</h1>${body}</main></body></html>`, { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
function invalid() {
  return page("This link could not be used", '<p>The link may be expired, invalid, already used, or temporarily unavailable. Request a fresh email, or sign in if your account is already verified.</p><p><a href="/login?mode=resend">Resend verification email</a></p><p><a href="/login?mode=recover">Request password reset</a></p><p><a href="/login">Sign in</a></p>', 400);
}
function form(action: EmailAction, message = "", status = 200) {
  const recovery = action.type === "recovery";
  return page(recovery ? "Choose a new password" : "Confirm your email", `${message}<p>${recovery ? "Enter a new password for the account associated with this email link." : "Continue to verify the account associated with this email link and sign in. Only continue if you requested this email."}</p><form method="post" action="/auth/confirm"><input type="hidden" name="type" value="${action.type}"><input type="hidden" name="token_hash" value="${action.token}">${recovery ? '<label for="password">New password</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required><label for="confirmation">Confirm new password</label><input id="confirmation" name="confirmation" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>' : ""}<button type="submit">${recovery ? "Reset password" : "Verify email and continue"}</button></form><p><a href="/login">Back to sign in</a></p>`, status);
}
export async function GET(request: NextRequest) {
  const action = readEmailAction(request.nextUrl.searchParams);
  return action ? form(action) : invalid();
}
export async function POST(request: NextRequest) {
  // Explicit same-origin form submission prevents link preview GETs from consuming the token.
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return invalid();
  const size = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(size) || size > 8192) return invalid();
  let params: URLSearchParams;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return invalid();
    params = new URLSearchParams(raw);
  } catch { return invalid(); }
  const action = readEmailAction(params);
  if (!action) return invalid();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return invalid();
  const success = NextResponse.redirect(new URL("/onboarding", request.url), { status: 303, headers });
  // Recovery uses an isolated in-memory session, never the user's current browser session.
  // No recovery session is written to the browser, even if password update fails.
  const supabase = action.type === "recovery"
    ? createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    : createServerClient(url, anon, { cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => { items.forEach(({ name, value, options }) => success.cookies.set(name, value, options)); },
      } });
  const result = await completeEmailAction(action, params.get("password") ?? "", params.get("confirmation") ?? "", {
    async verify(value) {
      // Use purpose-specific types: a recovery token must not be accepted as signup.
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: value.token, type: value.type });
      return !error && !!data.session && !!data.user;
    },
    async changePassword(password) {
      const { error } = await supabase.auth.updateUser({ password });
      return !error;
    },
  });
  if (action.type === "recovery" && result !== "password-invalid") {
    // Best effort: revoke only the temporary recovery session. Never sign out unrelated browser sessions.
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* No recovery cookie exists. */ }
  }
  if (result === "confirmed") return success;
  if (result === "reset") return page("Password updated", '<p>Your password has been changed. Return to sign in using your new password. If you are already signed in to another account, sign out first.</p><p><a href="/login">Sign in</a></p>');
  if (result === "password-invalid") return form(action, '<p role="alert">Use matching passwords of 8 to 128 characters.</p>', 400);
  return invalid();
}
