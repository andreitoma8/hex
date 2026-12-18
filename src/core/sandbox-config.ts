import fs from 'node:fs';
import path from 'node:path';

/**
 * Claude Code's Bash sandbox for an audit project, written to the auditor's own
 * `.claude/settings.local.json` (never committed). Audited code is untrusted: `forge test`
 * runs it, `ffi` lets it run shell commands, and Foundry loads `.env` by itself, so a
 * permission rule on the command text cannot stop what the code does. The sandbox is
 * enforced by the OS for every child process.
 *
 * - `autoAllowBashIfSandboxed: false` keeps permission rules and auto mode in force.
 * - `allowUnsandboxedCommands: false` gives a failed command no retry outside the sandbox.
 * - `failIfUnavailable: true` makes Claude Code refuse to start rather than run unprotected
 *   (Linux needs bubblewrap and socat; native Windows has no sandbox).
 * - `allowedDomains` covers what a Foundry or Hardhat build fetches. Any other host, such as
 *   an RPC for fork tests, is decided one request at a time.
 */
export const HEX_SANDBOX = {
  enabled: true,
  autoAllowBashIfSandboxed: false,
  allowUnsandboxedCommands: false,
  failIfUnavailable: true,
  network: {
    allowedDomains: [
      'github.com',
      'api.github.com',
      'codeload.github.com',
      '*.githubusercontent.com',
      'binaries.soliditylang.org',
      'registry.npmjs.org',
    ],
  },
} as const;

export const SANDBOX_REQUIREMENTS =
  'Claude Code will not start without its sandbox: on Linux install bubblewrap and socat; native Windows has no sandbox (use WSL2).';

/**
 * Set the `sandbox` key of the project's `.claude/settings.local.json` to HEX_SANDBOX.
 * Every other key in the file is left as it is.
 */
export function ensureSandboxConfig(projectDir: string): 'added' | 'updated' | 'unchanged' {
  const file = path.join(projectDir, '.claude', 'settings.local.json');
  let cfg: Record<string, unknown> = {};
  if (fs.existsSync(file)) {
    try {
      cfg = JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
      throw new Error(`${file} is not valid JSON; fix it and re-run.`);
    }
  }
  const prev = cfg.sandbox;
  if (JSON.stringify(prev) === JSON.stringify(HEX_SANDBOX)) return 'unchanged';
  const sandbox = JSON.parse(JSON.stringify(HEX_SANDBOX));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...cfg, sandbox }, null, 2) + '\n', 'utf-8');
  return prev ? 'updated' : 'added';
}
