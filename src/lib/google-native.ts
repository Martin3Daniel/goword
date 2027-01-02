import { Capacitor } from '@capacitor/core';
import { GoogleSignIn, ErrorCode } from '@capawesome/capacitor-google-sign-in';
import { createClient } from '@/lib/supabase/client';

const WEB_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID ??
  '262690881817-j3mgb7s0oss2oma8nacefhj9ekhjh2ik.apps.googleusercontent.com';

let ready: Promise<void> | null = null;

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function ensureNativeGoogleReady(): Promise<void> {
  if (!isNativePlatform()) return Promise.resolve();
  if (!ready) {
    ready = GoogleSignIn.initialize({ clientId: WEB_CLIENT_ID });
  }
  return ready;
}

export async function signInWithGoogleNative(): Promise<void> {
  if (!isNativePlatform()) return;
  await ensureNativeGoogleReady();
  const result = await GoogleSignIn.signIn();
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: result.idToken,
  });
  if (error) throw error;
}

export function isGoogleSignInCanceled(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? (error as { code?: string }).code : undefined;
  return code === ErrorCode.SignInCanceled || code === ErrorCode.AuthorizationCanceled;
}
