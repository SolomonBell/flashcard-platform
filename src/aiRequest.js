import { getSupabaseClient } from './supabaseClient.js';

export async function requestAI(action, body) {
  const sb = await getSupabaseClient();
  const {data, error} = await sb.auth.getSession();
  if (error || !data?.session?.access_token) throw Error('Please sign in again.');
  const response = await fetch('/api/' + action, {
    method:'POST', signal:AbortSignal.timeout(action === 'grade' ? 30000 : 70000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer ' + data.session.access_token},
    body:JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'AI is temporarily unavailable.');
  return result;
}
