import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function getToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function signOut() {
  await supabase.auth.signOut().catch(() => {});
  localStorage.removeItem("bs_token");
  localStorage.removeItem("bs_refresh");
  localStorage.removeItem("bs_seller");
  document.cookie = "bs_token=; path=/; max-age=0";
}
