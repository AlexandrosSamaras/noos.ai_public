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
assert(manifest.version === '3.4.0', `manifest.version expected 3.4.0, got ${manifest.version}`);
assert(manifest.name === 'Noos.AI: Screen-to-Text AI, Writing Style Rewriter & Notion Export', `Unexpected manifest.name: ${manifest.name}`);
assert(manifest.description.length <= 132, `manifest.description exceeds 132 chars (${manifest.description.length})`);
assert(!JSON.stringify(manifest).includes('http://localhost'), 'manifest.json must not include http://localhost');
assert(manifest.host_permissions.includes('https://api.notion.com/*'), 'host_permissions must include https://api.notion.com/*');
assert(!('web_accessible_resources' in manifest), 'manifest.json must NOT contain redundant web_accessible_resources');

// 2. Syntax checks across all extension JS files
const jsFiles = ['background.js', 'content.js', 'content_utils.js', 'live_hud.js', 'options.js', 'popup.js', 'welcome.js'];
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' });
  } catch (e) {
    failures.push(`Syntax error in ${f}: ${e.stderr?.toString() || e.message}`);
  }
}

// 3. Global banned phrases & privacy/honesty assertions across all runtime + listing files
const filesToScan = [
  'manifest.json',
  'background.js',
  'content.js',
  'content.css',
  'content_utils.js',
  'live_hud.js',
  'options.html',
  'options.css',
  'options.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'welcome.html',
  'welcome.js',
  'CWS_STORE_LISTING_v3.4.txt'
];

const bannedPatterns = [
  { name: 'Voice-Cloned', re: /Voice-Cloned/i },
  { name: 'Voice Cloning', re: /Voice\s*Cloning/i },
  { name: 'Visual Notion Clipper', re: /Visual\s+Notion\s+Clipper/i },
  { name: 'Unlimited Local', re: /Unlimited\s+Local/i },
  { name: 'fonts.googleapis.com', re: /fonts\.googleapis\.com/i },
  { name: 'Zero-Bot', re: /Zero-Bot/i },
  { name: '150ms / 150 ms', re: /150\s*ms/i },
  { name: 'noos.ai v1.7', re: /noos\.ai\s+v1\.7/i },
  { name: 'enableNegativeAnimationOptions', re: /enableNegativeAnimationOptions/i }
];

for (const rel of filesToScan) {
  const txt = read(rel);
  for (const { name, re } of bannedPatterns) {
    assert(!re.test(txt), `${rel} contains banned pattern "${name}"`);
  }
}

// 4. P0/P1/P2 regression assertions
const bg = read('background.js');
assert(!bg.includes('gemini-2.0-flash'), 'background.js must not reference deprecated gemini-2.0-flash');
assert(bg.includes('googleSearch'), 'background.js BYOK search must include googleSearch tool');
assert(bg.includes('groundingMetadata'), 'background.js must extract groundingMetadata citations in BYOK search');
assert(bg.includes('X-License-Key'), 'background.js must send X-License-Key header instead of query param');
assert(bg.includes('res.status === 403'), 'background.js must revoke stale isPremium on HTTP 403');
assert(bg.includes('!settings.isPremium || !settings.licenseKey'), 'syncCloudSettings must be gated on active paid license');

const cs = read('content.js');
assert(cs.includes('checkout.stripe.com'), 'DISABLED_DOMAINS must include checkout.stripe.com');
assert(cs.includes("window.location.origin !== 'https://noosai.co.uk'"), 'content.js must enforce strict https://noosai.co.uk origin check');
assert(cs.includes("window.location.pathname !== '/thank-you'"), 'content.js must enforce strict /thank-you path check');
assert(!cs.includes("params.get('key')"), 'content.js must never read ?key= from arbitrary websites');
assert(!cs.includes('data-copy-text'), 'content.js must not store copy text in light-DOM data-copy-text');
assert(!cs.includes('noosai-inline-license-input'), 'content.js must not render inline license input on arbitrary pages');
assert(cs.includes("e.code === 'KeyW' && e.altKey && !e.ctrlKey && !e.metaKey"), 'content.js must use e.code KeyW for Mac Option+W');
assert(cs.includes('noosai-extension-ready'), 'content.js must dispatch noosai-extension-ready on /app/sandbox');

const hud = read('live_hud.js');
assert(hud.includes('hudConsentCheckbox'), 'live_hud.js must require mandatory participant consent checkbox');
assert(hud.includes("window.location.origin === 'https://noosai.co.uk'"), 'live_hud.js must enforce strict origin check');

const optsHtml = read('options.html');
assert(!optsHtml.includes('gemini-2.0-flash'), 'options.html must not list deprecated gemini-2.0-flash');
assert(optsHtml.includes('byokFreeLockBanner'), 'options.html must include Free-user BYOK lock notice');
assert(optsHtml.includes('useByokKeyOptions'), 'options.html must include explicit Use My Local Gemini Key toggle');
assert(!optsHtml.includes('$39'), 'options.html should use unified EUR (€39) pricing');

const welcomeJs = read('welcome.js');
assert(welcomeJs.includes('https://noosai.co.uk/app/sandbox.html'), 'welcome.js must launch live https sandbox');

assert(!fs.existsSync(path.join(root, 'CWS_STORE_LISTING_v3.3.txt')), 'Old CWS_STORE_LISTING_v3.3.txt must be deleted');
const listing = read('CWS_STORE_LISTING_v3.4.txt');
assert(listing.includes('https://noosai.co.uk/privacy.html'), 'CWS listing must declare Privacy Policy URL');

const zipPath = path.join(root, 'dist', `NoosAI_v${manifest.version}_PRO.zip`);
assert(fs.existsSync(zipPath) && fs.statSync(zipPath).size > 50000, `Packaged zip missing or too small: ${zipPath}`);

if (failures.length > 0) {
  console.error('VERIFICATION FAILED:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log(`ALL CHECKS PASSED (${jsFiles.length}/${jsFiles.length} JS files, manifest v${manifest.version}, zip ${fs.statSync(zipPath).size} bytes).`);
