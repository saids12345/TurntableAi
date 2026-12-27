import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabaseServer";
import { hasProAccess } from "@/lib/plans";
import { defaultOwnerDestination } from "@/lib/authCustomerJourney";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url), { headers: { "Cache-Control": "no-store" } });
  try {
    const supabase = await getSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return go("/login");
    const { data: profile, error: profileError } = await supabase.from("profiles")
      .select("plan,is_pro,stripe_subscription_status,stripe_trial_used_at")
      .eq("id", user.id).maybeSingle();
    if (profileError || !profile) return go("/billing");
    return go(defaultOwnerDestination(profile, hasProAccess({ isPro: profile.is_pro,
      plan: profile.plan, stripeSubscriptionStatus: profile.stripe_subscription_status })));
  } catch { return go("/billing"); }
}
