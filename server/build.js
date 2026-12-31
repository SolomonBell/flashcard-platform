const {cpSync, mkdirSync} = require('node:fs');
const {execFileSync} = require('node:child_process');

// Production secrets are intentionally unavailable to preview builds.
if (process.env.VERCEL_ENV === 'production') {
  if (!process.env.AI_ALLOWED_EMAILS?.trim()) throw Error('Missing AI allowlist');
  execFileSync(process.execPath, ['server/checkAI.js'], {stdio:'inherit'});
  // Only explicitly selected production revisions may run the metered check.
  const selected = process.env.AI_SMOKE_COMMIT;
  if (/^[a-f0-9]{40}$/.test(selected || '') && selected === process.env.VERCEL_GIT_COMMIT_SHA)
    execFileSync(process.execPath, ['server/smokeAI.js'], {stdio:'inherit'});
}

// Keep server code, tests and local configuration out of the static site.
mkdirSync('dist', {recursive:true});
for (const path of ['index.html','style.css','icon.png','assets','src']) {
  cpSync(path, 'dist/' + path, {recursive:true});
}
