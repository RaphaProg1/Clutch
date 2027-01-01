import type { User } from "@supabase/supabase-js";

export function needsOnboarding(user: Pick<User, "user_metadata">): boolean {
  return user.user_metadata?.clutch_onboarding_v1 !== true;
}
