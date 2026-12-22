// src/app/auth/callback/route.ts
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { authDestination, completeCallbackExchange } from "@/lib/authCustomerJourney";

export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const redirect = authDestination(searchParams.get("redirect"));
  const go = (path: string) => NextResponse.redirect(new URL(path, origin), {
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });

  // Legacy recovery emails must not establish a normal session without a reset.
  // The new recovery template uses /auth/confirm and a purpose-specific token.
  if (searchParams.get("recovery") === "1") {
    return go("/login?mode=recover&auth_error=callback");
  }
  const failure = `/login?auth_error=callback&redirect=${encodeURIComponent(redirect)}`;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!code || !url || !anon) return go(failure);

  // Bind cookie writes to the success response. Discard them on a failed exchange.
  const success = go(redirect);
  const accepted = await completeCallbackExchange(async () => {
    const supabase = createServerClient(url, anon, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll(items) {
          items.forEach(({ name, value, options }) => {
            success.cookies.set(name, value, options);
          });
        },
      },
    });
    return supabase.auth.exchangeCodeForSession(code);
  });

  return accepted ? success : go(failure);
}
