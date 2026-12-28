import { describe, it, expect } from 'vitest';
import { lintFindingText } from './finding-lint.js';

const lint = (description: string) => lintFindingText({ description });

describe('lintFindingText', () => {
  it('accepts a clean finding', () => {
    expect(
      lintFindingText({
        title: 'One failing transfer blocks every queued exit',
        description: [
          '`processExits(...)` pays all exits in one loop, so one failing transfer reverts the batch:',
          '',
          '```solidity',
          '// @audit-issue One receiver that cannot be paid blocks every exit behind it.',
          'asset.safeTransfer(exits[i].receiver, exits[i].amount);',
          '```',
          '',
          'Anyone can queue such an exit. The latest exits wait in the pipeline.',
        ].join('\n'),
        recommendation: 'Consider recording a failed transfer as claimable by the receiver.',
      }),
    ).toEqual([]);
  });

  it.each([
    ['Our PoC drains the vault.', 'PoC'],
    ['A proof-of-concept is available.', 'proof-of-concept'],
    ['See `test/hex-pocs/exit.t.sol`.', 'hex-pocs'],
    ['Details are in `.hex/validations/memo.md`.', '.hex/'],
    ['Same cause as H-012.', 'H-012'],
    ['In a simulated deployment the vault lost funds.', 'simulated'],
    ['This was found by fuzzing the vault.', 'fuzzing'],
    ['Reported by hunter-bot.', 'hunter-bot'],
    ['AuditAgent flagged this.', 'AuditAgent'],
    ['Found with /hunt on the vault.', '/hunt'],
    ['The check on line 56 is missing.', 'line 56'],
    ['The loop reverts — nobody exits.', '—'],
    ['**Impact**: users cannot exit.', '**Impact**:'],
    ['**Impact:** users cannot exit.', '**Impact:**'],
    ['## Impact', '## I'],
  ])('flags %j', (text, matched) => {
    const warnings = lint(text);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^description /);
    expect(warnings[0]).toContain(`"${matched}"`);
  });

  it('ignores client code, but reads our @audit comments in it', () => {
    expect(lint('```solidity\n// simulated on line 12 — see PoC\nfoo();\n```')).toEqual([]);
    expect(lint('```solidity\n// @audit-issue The PoC drains this.\nfoo();\n```')).toHaveLength(1);
  });

  it('ignores identifiers in inline code', () => {
    expect(lint('`simulate(...)` ignores the fee.')).toEqual([]);
  });

  it('does not mistake source paths for skills', () => {
    expect(lint('The `src/fuzz/Vault.sol` contract and `lib/hunt/A.sol` differ.')).toEqual([]);
  });

  it('checks only the published text fields', () => {
    const fields = { notes: 'PoC in test/hex-pocs, from hunter-bot', severity: 'Low' };
    expect(lintFindingText(fields as Record<string, unknown>)).toEqual([]);
    expect(lintFindingText({ title: 'PoC', recommendation: 'See H-001.' })).toHaveLength(2);
  });
});
