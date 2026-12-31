// Same-origin Node functions. Only verified Supabase users on the owner's
// allowlist can trigger metered calls. No privileged database key is needed.
const limits = new Map();
function admit(id, deck) {
  // Per-instance burst guard only. The provider balance is the global cap.
  const minute = Math.floor(Date.now() / 60000);
  const key = id + ':' + deck;
  let counter = limits.get(key);
  if (counter?.minute !== minute) {
    counter = {minute, count: 0};
    limits.set(key, counter);
  }
  return ++counter.count <= (deck ? 3 : 30);
}
const {valid, complete} = require('./claude.js');

module.exports = function endpoint(action) {
  const deck = action === 'generate-deck';
  return async (req, res) => {
    res.setHeader('Cache-Control','no-store');
    const fail = (code, error) => res.status(code).json({error});
    if (req.method !== 'POST') return fail(405,'POST required.');
    const token = req.headers.authorization;
    if (!/^Bearer [^\s]+$/i.test(token || '')) return fail(401,'Sign in again.');
    const allowed = (process.env.AI_ALLOWED_EMAILS || '').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
    const key = process.env.ANTHROPIC_API_KEY;
    if (!allowed.length || !key) return fail(503,'AI is not configured yet.');
    const input = req.body || {};
    if (deck ? !valid(input.text,40000) :
        !valid(input.promptFront,2000) || !valid(input.expectedAnswer,4000) || !valid(input.userAnswer,4000))
      return fail(400, deck ? 'Use a shorter PDF with up to 40,000 characters of readable text.' : 'Check your question and answer lengths.');
    try {
      const {config} = await import('../src/config.js');
      const check = await fetch(config.supabaseUrl + '/auth/v1/user', {
        headers:{apikey:config.supabaseAnonKey, Authorization:token},
        signal:AbortSignal.timeout(8000), redirect:'error'
      });
      if (!check.ok) return check.status>=500 ? fail(503,'Sign-in service unavailable.') : fail(401,'Sign in again.');
      const user = await check.json();
      const email = typeof user.email === 'string' ? user.email.toLowerCase() : '';
      const validEmail = /^[^@\s]+@[^@\s]+$/.test(email);
      // Match a full address or the exact domain, including its @ boundary.
      if (!user.id || !user.email_confirmed_at || !validEmail ||
          !(allowed.includes(email) || allowed.includes(email.slice(email.indexOf('@')))))
        return fail(403,'AI is unavailable for this account.');
      if (!admit(user.id, deck)) return fail(429,'Wait a minute before trying again.');
      const {result} = await complete(deck, input);
      return res.status(200).json(result);
    } catch (error) {
      if (error.status === 429) return fail(429,'AI is temporarily unavailable.');
      return fail(502,'Could not complete the AI request. Please try again.');
    }
  };
};
