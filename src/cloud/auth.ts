// Cuentas con correo (Supabase Auth): enlace o código de 6 dígitos enviado por correo.
import { createClient, type Session } from '@supabase/supabase-js';
import { CLOUD_KEY, CLOUD_URL } from './api';

export const supabase = createClient(CLOUD_URL, CLOUD_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'estudio3d.cuenta' },
});

let session: Session | null = null;
const ls = new Set<() => void>();
supabase.auth.getSession().then(({ data }) => { session = data.session; ls.forEach((f) => f()); }).catch(() => {});
supabase.auth.onAuthStateChange((_e, s) => { session = s; ls.forEach((f) => f()); });

export const currentSession = () => session;
export const accessToken = () => session?.access_token ?? null;
export const onSession = (f: () => void) => { ls.add(f); return () => { ls.delete(f); }; };

/** Dirección a la que vuelve el enlace del correo: la misma página de la app. */
const back = () => location.origin + location.pathname;

export async function sendLogin(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: back(), shouldCreateUser: true } });
  if (error) throw new Error(error.message.includes('rate') ? $t('Espera un minuto antes de pedir otro correo.') : $t('No se pudo enviar el correo. Revisa la dirección.'));
}
export async function verifyCode(email: string, token: string) {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' });
  if (error) throw new Error($t('El código no es correcto o ya venció. Pide otro correo.'));
}
export const logout = () => supabase.auth.signOut();

import { setTokenSource } from './api';
import { $t } from '../i18n';
setTokenSource(accessToken);
