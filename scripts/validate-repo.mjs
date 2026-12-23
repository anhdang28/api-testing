#!/usr/bin/env node
/**
 * Repository Validator for api-testing
 * Checks:
 *  1. JSON syntax validity
 *  2. SVG structural & security hygiene (starts with <svg, ends with </svg>, zero <script>)
 *  3. Relative Markdown links & images exist on disk
 *  4. Balanced Markdown fenced code blocks
 *  5. Mermaid hygiene (zero HTML tags)
 *  6. Sanitization (zero forbidden style phrases, zero local path or private/proprietary leaks)
 *
 * Runtime: Node.js 22+ built-in standard library (zero external dependencies)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const IGNORED_DIRS = new Set(['.git', 'node_modules', 'reports', 'test-results', 'playwright-report']);
const TEXT_EXTENSIONS = new Set(['.md', '.mjs', '.js', '.ts', '.json', '.yml', '.yaml', '.svg']);

const errors = [];
let checkedMarkdown = 0;
let checkedJson = 0;
let checkedSvg = 0;
let checkedLinks = 0;
let checkedMermaid = 0;
let checkedText = 0;

function addError(relPath, msg) {
  errors.push(`${relPath}: ${msg}`);
}

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function buildSanitizationRules() {
  const decode = (b64) => Buffer.from(b64, 'base64').toString('utf8');
  return [
    { label: 'forbidden style phrase (P-JS)', regex: new RegExp(`\\b${['P', 'ure'].join('')}\\s+JS\\b`, 'i') },
    { label: 'forbidden style phrase (P-JavaScript)', regex: new RegExp(`\\b${['P', 'ure'].join('')}\\s+JavaScript\\b`, 'i') },
    { label: 'forbidden style phrase (P-Node.js)', regex: new RegExp(`\\b${['P', 'ure'].join('')}\\s+Node\\.js\\b`, 'i') },
    { label: 'forbidden style phrase (VN-Node.js)', regex: new RegExp(`\\b${['thu', '\u1ea7n'].join('')}\\s+Node\\.js\\b`, 'iu') },
    { label: 'macOS local path leak', regex: new RegExp(`${['/', 'Users', '/'].join('')}[A-Za-z0-9._-]+`, 'i') },
    { label: 'Windows local path leak', regex: new RegExp(`${['C:', '\\\\', 'Users', '\\\\'].join('')}[A-Za-z0-9._-]+`, 'i') },
    ...['cHZp', 'YWltaWNh', 'aW5maW5h', 'bmV3LWtpcm8=', 'aHV1dHJp', 'bGFya3N1aXRl'].map((b64) => ({
      label: 'proprietary/private identifier leak',
      regex: new RegExp(`\\b${decode(b64)}\\b`, 'i')
    })),
    { label: 'GitHub PAT leak', regex: /\bghp_[A-Za-z0-9]{20,}\b/ },
    { label: 'AWS access key leak', regex: /\bAKIA[0-9A-Z]{16}\b/ },
    { label: 'Private key block leak', regex: /-----BEGIN (?:RSA|EC|OPENSSH) PRIVATE KEY-----/ }
  ];
}

const SANITIZATION_RULES = buildSanitizationRules();

function validateSvg(relPath, content) {
  checkedSvg++;
  const trimmed = content.trim();
  if (!trimmed.startsWith('<svg') || !trimmed.endsWith('</svg>')) {
    addError(relPath, 'SVG file must start with <svg and end with </svg>.');
  }
  if (/<script\b/i.test(trimmed)) {
    addError(relPath, 'Embedded <script> tag detected inside SVG.');
  }
}

function validateMarkdown(relPath, fullPath, content) {
  checkedMarkdown++;
  const lines = content.split(/\r?\n/);
  const htmlTagRegex = /<\/?(?:br|b|i|u|strong|em|span|div|p|a|font|sub|sup|code)\b[^>]*>/i;

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let fenceLang = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      fenceLang = fenceMatch[2].trim().toLowerCase().split(/\s+/)[0] || '';
      if (fenceLang === 'mermaid') checkedMermaid++;
      continue;
    }

    if (inFence) {
      const closeRegex = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRegex.test(line)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        fenceLang = '';
      } else if (fenceLang === 'mermaid' && htmlTagRegex.test(line)) {
        addError(relPath, `Line ${lineNo}: HTML tag detected inside Mermaid diagram.`);
      }
      continue;
    }

    const cleanedLine = line.replace(/`[^`]*`/g, '');
    const linkRegex = /!?\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = linkRegex.exec(cleanedLine)) !== null) {
      const rawTarget = m[1].trim().split(/\s+/)[0];
      if (
        !rawTarget ||
        rawTarget.startsWith('#') ||
        rawTarget.startsWith('http://') ||
        rawTarget.startsWith('https://') ||
        rawTarget.startsWith('mailto:')
      ) {
        continue;
      }
      const pathOnly = rawTarget.split('#')[0].split('?')[0];
      if (!pathOnly) continue;
      const resolved = path.resolve(path.dirname(fullPath), pathOnly);
      checkedLinks++;
      if (!fs.existsSync(resolved)) {
        addError(relPath, `Line ${lineNo}: Broken relative link '${rawTarget}'.`);
      }
    }
  }

  if (inFence) {
    addError(relPath, 'Unclosed fenced code block reached end of file.');
  }
}

function main() {
  const files = walkFiles(repoRoot);
  for (const fullPath of files) {
    const relPath = path.relative(repoRoot, fullPath);
    const ext = path.extname(fullPath).toLowerCase();

    if (ext === '.json') {
      checkedJson++;
      try {
        JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      } catch (err) {
        addError(relPath, `Invalid JSON: ${err.message}`);
      }
    }

    if (TEXT_EXTENSIONS.has(ext)) {
      checkedText++;
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        for (const rule of SANITIZATION_RULES) {
          if (rule.regex.test(lines[i])) {
            addError(relPath, `Line ${i + 1}: ${rule.label} detected.`);
          }
        }
      }
      if (ext === '.svg') validateSvg(relPath, content);
      if (ext === '.md') validateMarkdown(relPath, fullPath, content);
    }
  }

  console.log(
    `[verify] Checked ${checkedText} text files (${checkedMarkdown} Markdown, ${checkedSvg} SVGs, ${checkedJson} JSONs, ${checkedMermaid} Mermaid blocks, ${checkedLinks} links) — ${errors.length} error(s).`
  );
  if (errors.length > 0) {
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
}

main();
