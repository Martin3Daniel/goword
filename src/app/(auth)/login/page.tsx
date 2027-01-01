"use client";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const supabase = createClient();
  async function signIn() {
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  }
  return (
    <main style={{ padding: 24, maxWidth: 400, margin: "0 auto" }}>
      <h1>GoWord</h1>
      <button onClick={signIn} style={{ minHeight: 44 }}>Sign in with Google</button>
    </main>
  );
}
