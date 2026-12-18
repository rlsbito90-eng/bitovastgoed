import { BitoAiError } from './service.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function parseBearer(header) {
  const match = typeof header === 'string' && header.length <= 8192
    ? /^Bearer ([^\s,]+)$/i.exec(header) : null;
  if (!match || !JWT.test(match[1])) throw new BitoAiError('unauthorized');
  return match[1];
}

// Bound to a NEW user-scoped Supabase client on each request. Never pass the
// service-role client here. Auth verifies the access token; the SQL RPC checks
// the same token's current session row and database admin role.
export async function verifyCrmAdmin(userClient, token) {
  let result;
  try { result = await userClient.auth.getUser(token); }
  catch { throw new BitoAiError('auth_unavailable'); }
  const user = result?.data?.user;
  if (result?.error || typeof user?.id !== 'string' || !UUID.test(user.id) ||
      user.is_anonymous !== false || typeof user.email !== 'string' ||
      !user.email || typeof user.email_confirmed_at !== 'string' || !user.email_confirmed_at) {
    throw new BitoAiError('unauthorized');
  }
  let permission;
  try { permission = await userClient.rpc('bito_ai_session_authorized', {}); }
  catch { throw new BitoAiError('auth_unavailable'); }
  if (permission?.error || typeof permission?.data !== 'boolean') throw new BitoAiError('auth_unavailable');
  if (permission.data !== true) throw new BitoAiError('not_authorized');
  return Object.freeze({ userId: user.id.toLowerCase(), isAdmin: true });
}
