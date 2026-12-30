import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const assert = (cond, msg) => { if (!cond) failures.push(msg); };

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// 1. Manifest checks
const manifest = JSON.parse(read('manifest.json'));
assert(manifest.manifest_version === 3, 'manifest_version must be 3');
assert(manifest.version === '3.3.1', `manifest.version expected 3.3.1, got ${manifest.version}`);
assert(!JSON.stringify(manifest).includes('http://localhost'), 'manifest.json must not include http://localhost');
assert(manifest.host_permissions.includes('https://api.notion.com/*'), 'host_permissions must include https://api.notion.com/*');
assert(Array.isArray(manifest.web_accessible_resources) && JSON.stringify(manifest.web_accessible_resources).includes('content.css'), 'web_accessible_resources must expose content.css');

// 2. Syntax checks across all extension JS files
const jsFiles = ['background.js', 'content.js', 'content_utils.js', 'live_hud.js', 'options.js', 'popup.js', 'welcome.js'];
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' });
  } catch (e) {
    failures.push(`Syntax error in ${f}: ${e.stderr?.toString() || e.message}`);
  }
}

// 3. P0/P1 regression assertions
const bg = read('background.js');
assert(!bg.includes('gemini-2.0-flash'), 'background.js must not reference deprecated gemini-2.0-flash');
assert(bg.includes('googleSearch'), 'background.js BYOK search must include googleSearch tool');
assert((bg.match(/isPremium:\s*false,\s*licenseTier:\s*'free'/g) || []).length >= 3, 'background.js must clear stale isPremium on 403 across all 3 callers');
assert(bg.includes('!settings.isPremium || !settings.licenseKey'), 'syncCloudSettings must be gated on active paid license');

const cs = read('content.js');
assert(cs.includes('checkout.stripe.com'), 'DISABLED_DOMAINS must include checkout.stripe.com');
assert(!cs.includes('handleTranslateSummary(targetLang)'), 'content.js must not call undefined handleTranslateSummary(targetLang)');
assert(!cs.includes('.includes("Searching the web")'), 'content.js must use case-insensitive searching-the-web check');
assert(cs.includes("statusEl.style.display = 'block'"), 'content.js must unhide #noosai-auto-activate-status');
assert(cs.includes('noosai-cws-review-nudge'), 'content.js must include 5-action CWS review loop');
assert(cs.includes('isMonthlyPaidLimit'), 'content.js must distinguish monthly paid limits with upgrade CTA');

const optsHtml = read('options.html');
const optsJs = read('options.js');
assert(!optsHtml.includes('gemini-2.0-flash'), 'options.html must not list deprecated gemini-2.0-flash');
assert(optsHtml.includes('byokFreeLockBanner'), 'options.html must include Free-user BYOK lock notice');
assert(!optsHtml.includes('$39') && !optsJs.includes('$39'), 'options files should use unified EUR (€39) pricing');

const welcomeJs = read('welcome.js');
assert(welcomeJs.includes('https://noosai.co.uk/app/sandbox.html'), 'welcome.js must launch live https sandbox');

const listing = read('CWS_STORE_LISTING_v3.3.txt');
assert(listing.includes('https://noosai.co.uk/privacy.html'), 'CWS listing must declare Privacy Policy URL');

const zipPath = path.join(root, 'dist', `NoosAI_v${manifest.version}_PRO.zip`);
assert(fs.existsSync(zipPath) && fs.statSync(zipPath).size > 50000, `Packaged zip missing or too small: ${zipPath}`);

if (failures.length > 0) {
  console.error('VERIFICATION FAILED:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log(`ALL CHECKS PASSED (${jsFiles.length}/${jsFiles.length} JS files, manifest v${manifest.version}, zip ${fs.statSync(zipPath).size} bytes).`);
