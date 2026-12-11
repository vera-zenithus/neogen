/**
 * NeoGen v2 Phase 1 — Design Mockup Screenshot Capture
 * Uses Chrome headless via node child_process
 */

import { execSync, spawn } from 'child_process';
import { mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const OUT   = join(__dir, 'screenshots');
if (!existsSync(OUT)) mkdirSync(OUT);

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE   = 'http://localhost:7890/design/mockup-phase1.html';

// Each capture: { file, url (with query/hash), script, w, h }
const shots = [
  // ── Desktop ─────────────────────────────────────────────
  {
    name: '01-desktop-dashboard',
    w: 1440, h: 900,
    // dashboard is default active screen — no interaction needed
    js: '',
  },
  {
    name: '02-desktop-smart-input',
    w: 1440, h: 900,
    js: "document.querySelectorAll('.stab')[1].click();",
  },
  {
    name: '03-desktop-neo-panel',
    w: 1440, h: 900,
    js: "document.querySelectorAll('.stab')[2].click();",
  },
  // ── Mobile ──────────────────────────────────────────────
  {
    name: '04-mobile-dashboard',
    w: 393, h: 852,
    js: "document.querySelectorAll('.vbtn')[1].click();",
  },
  {
    name: '05-mobile-smart-input',
    w: 393, h: 852,
    js: "document.querySelectorAll('.vbtn')[1].click();",
    // mobile view doesn't have per-screen tabs; just show mobile shell
  },
];

// Use Chrome's --screenshot flag for each
// We'll use a small inline HTML wrapper that runs JS then takes a screenshot.
// Since --screenshot only captures once, we pass the JS via --run-all-compositor-stages-before-draw

// Actually use Chrome's remote debugging + screenshot approach via CDP
// Simpler: write a temp HTML per shot that auto-executes JS and renders

import { writeFileSync, readFileSync } from 'fs';

const baseHtml = readFileSync(join(__dir, 'mockup-phase1.html'), 'utf8');

for (const shot of shots) {
  const { name, w, h, js } = shot;
  const outPng = join(OUT, `${name}.png`);

  // Inject auto-execute script at end of body
  const injected = baseHtml.replace(
    '</body>',
    `<script>
      window.addEventListener('DOMContentLoaded', function() {
        setTimeout(function() {
          try { ${js} } catch(e) {}
        }, 300);
      });
    </script>
    </body>`
  );

  const tmpHtml = join(OUT, `_tmp_${name}.html`);
  writeFileSync(tmpHtml, injected);
  const tmpUrl = `file://${tmpHtml}`;

  try {
    execSync(
      `"${CHROME}" --headless=new --no-sandbox --disable-gpu \
        --window-size=${w},${h} \
        --screenshot="${outPng}" \
        --virtual-time-budget=1500 \
        --hide-scrollbars \
        "${tmpUrl}"`,
      { stdio: 'pipe', timeout: 20000 }
    );
    console.log(`OK  ${name}.png`);
  } catch (e) {
    console.error(`ERR ${name}:`, e.message.slice(0, 120));
  }

  // cleanup temp
  try { execSync(`rm "${tmpHtml}"`); } catch {}
}

console.log('\nScreenshots saved to: design/screenshots/');
