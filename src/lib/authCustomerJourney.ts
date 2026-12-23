import { sanitizeInternalPath } from "./safeInternalPath";

export const DEFAULT_AUTH_DESTINATION = "/auth/continue";
export const NEW_PASSWORD_MIN = 8;
export const EMAIL_COOLDOWN_MS = 60_000;
export const EMAIL_REQUEST_MESSAGE = "If this address is eligible, we’ll attempt to send an email. Check your inbox and spam folder. If it doesn’t arrive, try again after a minute. If you already have an account, sign in or reset your password.";

export function authDestination(value: unknown, fallback = DEFAULT_AUTH_DESTINATION): string {
  const path = sanitizeInternalPath(value, fallback);
  if (path === "/") return fallback;
  if (/[\\\u0000-\u0020\u007f]/.test(path)) return fallback;
  try {
    const url = new URL(path, "https://auth.invalid");
    if (url.origin !== "https://auth.invalid" || url.pathname.startsWith("//")) return fallback;
    if (url.pathname === "/login" || url.pathname.startsWith("/login/") ||
        (url.pathname.startsWith("/auth/") && url.pathname !== DEFAULT_AUTH_DESTINATION)) return fallback;
    return path;
  } catch { return fallback; }
}

export async function completeCallbackExchange(
  exchange: () => Promise<{
    data: { session: unknown; user: unknown } | null;
    error: unknown;
  }>,
): Promise<boolean> {
  try {
    const { data, error } = await exchange();
    return !error && !!data?.session && !!data.user;
  } catch {
    return false;
  }
}

export function defaultOwnerDestination(profile: {
  plan?: string | null; is_pro?: boolean | null;
  stripe_subscription_status?: string | null; stripe_trial_used_at?: string | null;
} | null, access: boolean): string {
  if (!profile || access || profile.is_pro === true ||
      profile.plan?.toLowerCase() === "pro" || profile.stripe_subscription_status ||
      profile.stripe_trial_used_at) return "/billing";
  return "/onboarding";
}

export function validNewPassword(password: string, confirmation: string): boolean {
  return password.length >= NEW_PASSWORD_MIN && password.length <= 128 && password === confirmation;
}

export type EmailAction = { type: "signup" | "recovery"; token: string };

export function readEmailAction(params: URLSearchParams): EmailAction | null {
  if (params.getAll("type").length !== 1 || params.getAll("token_hash").length !== 1) return null;
  const type = params.get("type");
  const token = params.get("token_hash");
  if ((type !== "signup" && type !== "recovery") || !token || !/^[A-Za-z0-9_-]{20,256}$/.test(token)) return null;
  return { type, token };
}

export async function completeEmailAction(action: EmailAction, password: string, confirmation: string, deps: {
  verify: (action: EmailAction) => Promise<boolean>;
  changePassword: (password: string) => Promise<boolean>;
}): Promise<"confirmed" | "reset" | "invalid" | "password-invalid" | "reset-failed"> {
  if (action.type === "recovery" && !validNewPassword(password, confirmation)) return "password-invalid";
  try {
    if (!await deps.verify(action)) return "invalid";
    if (action.type === "signup") return "confirmed";
    return await deps.changePassword(password) ? "reset" : "reset-failed";
  } catch { return "invalid"; }
}

export function authErrorMessage(code: unknown, mode: "signin" | "signup" | "resend" | "recover"): string {
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") return "Too many requests. Please wait before trying again.";
  if (mode === "signin" && code === "email_not_confirmed") return "Please confirm your email first. You can request a new verification email below.";
  if (mode === "signin" && code === "invalid_credentials") return "Unable to sign in with those details. Check your email and password or reset your password.";
  if (mode === "signup" && code === "weak_password") return "Choose a stronger password and try again.";
  return "We couldn't complete that request. Please try again shortly.";
}
