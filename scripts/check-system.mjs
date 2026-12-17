#!/usr/bin/env node
/**
 * Gambit Ledger design-system check.
 * Rules: raw hex/rgba in components, palette classes, arbitrary text sizes,
 * off-scale text sizes, hardcoded radii, <div onClick> buttons, raw <button>
 * without focus styling via class. Exits 1 on any unallowlisted finding.
 *
 * Usage: node scripts/check-system.mjs [--files <file>...] [--self-test]
 *        [--no-allowlist] [--json]
 */
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const ALLOWLIST_PATH = join(ROOT, 'scripts', 'check-allowlist.json');

function readAllowlist() {
  if (!existsSync(ALLOWLIST_PATH)) return [];
  try {
    return JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));
  } catch {
    return [];
  }
}

const TEXT_SCALE_PX = new Set([10, 11, 12, 13, 15, 17, 18, 22]);

const RULES = [
  {
    id: 'rule/raw-hex',
    pattern: /(?<![\w&#])#[0-9a-fA-F]{3,8}\b/g,
    message: 'raw hex colour; use a semantic token (check-allowlist if a true exception)',
  },
  {
    id: 'rule/raw-rgba',
    pattern: /rgba?\([^)]*\)/g,
    message: 'raw rgb()/rgba(); use a token colour or token alpha (bg-*/border-*/text-*)',
  },
  {
    id: 'rule/palette-use',
    pattern: /\b(?:bg|text|border|fill|ring|from|to)-((?:emerald|amber|gray|slate|zinc|neutral|stone|red|orange|yellow|lime|green|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g,
    message: 'framework palette class; use semantic tokens (success/warning/destructive/muted)',
  },
  {
    id: 'rule/arbitrary-text-size',
    pattern: /text-\[(\d+(?:\.\d+)?)px\]/g,
    message: 'arbitrary text size; use text-micro/caption/label/body/title/heading/display',
    check: (m) => !TEXT_SCALE_PX.has(Number(m[1])),
  },
  {
    id: 'rule/off-scale-text',
    pattern: /text-\[(\d+(?:\.\d+)?)px\]/g,
    message: '8-9px text is below the readable floor; use text-micro (10px) minimum for text',
    check: (m) => Number(m[1]) < 10,
  },
  {
    id: 'rule/arbitrary-radius',
    pattern: /rounded-\[(\d+)px\]/g,
    message: 'hardcoded radius; use rounded-sm/md/lg/xl/full or rounded-[var(--radius)] token',
  },
  {
    id: 'rule/div-button',
    pattern: /<div[^>]*onClick/g,
    message: 'div with onClick is not a button; use <button> or Button (trap/button-div)',
  },
  {
    id: 'rule/raw-button',
    pattern: /<button(?![^>]*className)/g,
    message: 'raw <button> without className has no focus/press styling; use Button or focus-ring',
  },
];

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
      yield* walk(full);
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      yield full;
    }
  }
}

function scanFile(file, allowlist) {
  const source = readFileSync(file, 'utf8');
  const rel = relative(ROOT, file).replaceAll('\\', '/');
  const lines = source.split('\n');
  const findings = [];
  lines.forEach((line, index) => {
    // Skip the token definition file itself: it is the palette source of truth.
    if (rel === 'src/design/tokens.ts') return;
    if (rel === 'src/index.css' && line.includes('--color-') === false && line.trim().startsWith('--')) return;
    for (const rule of RULES) {
      if (rule.id === 'rule/raw-button') continue; // handled below (multiline-aware)
      rule.pattern.lastIndex = 0;
      let match;
      while ((match = rule.pattern.exec(line)) !== null) {
        if (rule.check && !rule.check(match)) continue;
        const allowed = allowlist.some((entry) => entry.file === rel && entry.rule === rule.id);
        findings.push({
          file: rel,
          line: index + 1,
          rule: rule.id,
          message: rule.message,
          text: line.trim().slice(0, 160),
          allowed,
        });
      }
    }
  });

  // rule/raw-button: JSX opening tags can span lines and contain `=>` inside
  // braces. Scan the tag with brace-depth awareness: the tag ends at the first
  // `>` seen at brace depth 0 outside strings. Flag when no className= appears.
  for (let i = 0; i < lines.length; i++) {
    if (!/<button\b/.test(lines[i])) continue;
    const windowLines = lines.slice(i, i + 12).join('\n');
    let depth = 0;
    let tagEnd = -1;
    for (let j = 0; j < windowLines.length; j++) {
      const ch = windowLines[j];
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
      else if (ch === '>' && depth === 0) { tagEnd = j; break; }
    }
    const tag = tagEnd >= 0 ? windowLines.slice(0, tagEnd + 1) : windowLines;
    if (/\bclassName\s*=/.test(tag)) continue;
    const allowed = allowlist.some((entry) => entry.file === rel && entry.rule === 'rule/raw-button');
    findings.push({
      file: rel,
      line: i + 1,
      rule: 'rule/raw-button',
      message: 'raw <button> without className has no focus/press styling; use Button or focus-ring',
      text: tag.replace(/\s+/g, ' ').slice(0, 160),
      allowed,
    });
  }
  return findings;
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const noAllowlist = args.includes('--no-allowlist');
  const selfTest = args.includes('--self-test');
  const fileArgs = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--files') {
      for (let j = i + 1; j < args.length && !args[j].startsWith('--'); j++) fileArgs.push(args[j]);
    }
  }

  if (selfTest) {
    const plant = join(ROOT, '.design-system', 'plant.tsx');
    writeFileSync(plant, [
      'export const C = () => <div onClick={() => {}} className="bg-emerald-700 text-[8px] rounded-[3px] text-[#aabbcc]">x</div>;',
      'export const B = () => <button>plain</button>;',
    ].join('\n'));
    const findings = scanFile(plant, []);
    rmSync(plant);
    const ids = new Set(findings.map((f) => f.rule));
    const expected = ['rule/raw-hex', 'rule/palette-use', 'rule/off-scale-text', 'rule/arbitrary-radius', 'rule/div-button', 'rule/raw-button'];
    const missing = expected.filter((id) => !ids.has(id));
    if (missing.length) {
      console.error(`SELF-TEST FAILED: missing ${missing.join(', ')} (found ${[...ids].join(', ')})`);
      process.exit(1);
    }
    console.log('SELF-TEST PASSED: all rules seen failing on plant');
    process.exit(0);
  }

  const allowlist = noAllowlist ? [] : readAllowlist();
  const files = fileArgs.length
    ? fileArgs.map((f) => join(ROOT, f))
    : [...walk(join(ROOT, 'src'))];
  const all = files.flatMap((f) => scanFile(f, allowlist));
  const active = all.filter((f) => !f.allowed);

  if (json) {
    console.log(JSON.stringify({ findings: active, allowed: all.length - active.length }, null, 2));
  } else if (active.length) {
    for (const f of active) console.log(`${f.file}:${f.line} [${f.rule}] ${f.message}\n    ${f.text}`);
    console.log(`\n${active.length} finding(s), ${all.length - active.length} allowlisted`);
  } else {
    console.log(`check-system: clean (${all.length} allowlisted finding(s))`);
  }
  process.exit(active.length ? 1 : 0);
}

main();
