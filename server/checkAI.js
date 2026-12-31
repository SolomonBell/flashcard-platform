// Only request model metadata. Never log credentials or response bodies.
async function checkAI() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || key.trim() !== key) throw Error("Missing key or extra whitespace");
  const model = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
  const result = await fetch("https://api.anthropic.com/v1/models/" + encodeURIComponent(model), {
    headers: {'x-api-key': key, 'anthropic-version':'2023-06-01'},
    redirect: 'error', signal: AbortSignal.timeout(10000)
  });
  if (!result.ok) throw Error("Model lookup failed (HTTP " + result.status + ")");
  if (!(await result.json())?.id) throw Error("Unexpected model response");
}
module.exports = checkAI;
if (require.main === module) {
  checkAI().then(() => console.log('Anthropic model lookup passed.')).catch(error => {
    const safe = /^(Missing key or extra whitespace|Model lookup failed \(HTTP \d+\)|Unexpected model response)$/;
    console.error(safe.test(error.message) ? error.message : 'Could not reach Anthropic.');
    process.exitCode = 1;
  });
}
