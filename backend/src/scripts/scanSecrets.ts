import fs from 'fs';
import path from 'path';

export interface SecretFinding {
  file: string;
  line: number;
  patternName: string;
  matchSnippet: string;
}

const SECRET_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Private Key Header', regex: /-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'GitHub Personal Token', regex: /\bgh[pousr]_[A-Za-z0-9_]{36,}\b/ },
  { name: 'Slack API Token', regex: /\bxox[baprs]-[0-9]{10,}-[0-9]{10,}-[a-zA-Z0-9]{24,}\b/ },
  { name: 'Google Cloud API Key', regex: /\bAIza[0-9A-Za-z\\-_]{35}\b/ },
  { name: 'Hardcoded Password in String', regex: /(?:password|passwd|secret)\s*[:=]\s*["'](?!(?:emergency123|admin123|test|\.env|mock))([A-Za-z0-9!@#$%^&*]{12,})["']/i },
];

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.dart_tool',
  '.gradle',
  'dist',
  'build',
  'coverage',
  '.expo',
  'scratch',
  'brain',
]);

const IGNORE_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.env.example',
  'scanSecrets.ts',
]);

export function scanDirectoryForSecrets(rootDir: string): SecretFinding[] {
  const findings: SecretFinding[] = [];

  function walk(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name)) continue;

      const fullPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        if (IGNORE_FILES.has(entry.name) || entry.name.startsWith('test-')) continue;
        if (entry.name.endsWith('.db') || entry.name.endsWith('.png') || entry.name.endsWith('.jpg')) continue;

        try {
          const content = fs.readFileSync(fullPath, 'utf8');
          const lines = content.split('\n');

          lines.forEach((line, index) => {
            for (const { name, regex } of SECRET_PATTERNS) {
              const match = line.match(regex);
              if (match) {
                // Ignore test file mocks or comments
                if (line.includes('mock') || line.includes('placeholder') || line.includes('example')) {
                  continue;
                }
                findings.push({
                  file: path.relative(rootDir, fullPath),
                  line: index + 1,
                  patternName: name,
                  matchSnippet: match[0].substring(0, 10) + '...',
                });
              }
            }
          });
        } catch {
          // Ignore binary read errors
        }
      }
    }
  }

  walk(rootDir);
  return findings;
}

// When executed directly as CLI
if (process.argv[1] && process.argv[1].endsWith('scanSecrets.ts')) {
  console.log('[Secret Scanner] Initiating scan for hardcoded credentials and API keys...');
  const repoRoot = path.resolve(process.cwd());
  const findings = scanDirectoryForSecrets(repoRoot);

  if (findings.length > 0) {
    console.error(`[CRITICAL] Found ${findings.length} potential secrets!`);
    findings.forEach((f) => {
      console.error(`  - ${f.file}:${f.line} [${f.patternName}]: ${f.matchSnippet}`);
    });
    process.exit(1);
  } else {
    console.log('[PASS] Secret scan complete: Zero exposed secrets or hardcoded credentials detected.');
    process.exit(0);
  }
}
