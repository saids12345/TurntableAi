import { sanitizeInternalPath } from "./safeInternalPath";

export type BillingQuery = Record<string, string | string[] | undefined>;

export async function billingReturnPath(searchParams: Promise<BillingQuery>): Promise<string> {
  const path = sanitizeInternalPath((await searchParams).next);
  if (/[\\\u0000-\u001f\u007f]/.test(path)) return "/";

  // Keep the original query and fragment, but check the destination as a browser would.
  const origin = "https://billing.invalid";
  try {
    const target = new URL(path, origin);
    if (target.origin !== origin || target.pathname.startsWith("//")) return "/";
    if (/^\/(?:billing|login|auth|api|_next)(?:\/|$)/i.test(target.pathname)) return "/";
    return path;
  } catch {
    return "/";
  }
}
