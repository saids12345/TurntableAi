// src/app/auth/callback/route.ts
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authDestination } from "@/lib/authCustomerJourney";

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const redirect = authDestination(searchParams.get("redirect"));
  // Legacy recovery emails must not establish a normal session without a reset.
  // The new recovery template uses /auth/confirm and a purpose-specific token.
  if (searchParams.get("recovery") === "1") {
    return NextResponse.redirect(`${origin}/login?mode=recover&auth_error=callback`);
  }
  const failure = `${origin}/login?auth_error=callback&redirect=${encodeURIComponent(redirect)}`;

  const cookieStore = await cookies();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  if (!code) {
    return NextResponse.redirect(failure);
  }

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options);
        });
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(failure);
  }

  return NextResponse.redirect(`${origin}${redirect}`);
}
