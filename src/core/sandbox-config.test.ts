import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureSandboxConfig, HEX_SANDBOX } from './sandbox-config.js';

let project: string;
let file: string;

const read = () => JSON.parse(fs.readFileSync(file, 'utf-8'));

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'hex-sandbox-'));
  file = path.join(project, '.claude', 'settings.local.json');
});

afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

describe('ensureSandboxConfig', () => {
  it('creates .claude/settings.local.json with the sandbox block', () => {
    expect(ensureSandboxConfig(project)).toBe('added');
    expect(read()).toEqual({ sandbox: HEX_SANDBOX });
  });

  it('keeps the keys already in the file', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ enabledMcpjsonServers: ['hex'] }));
    expect(ensureSandboxConfig(project)).toBe('added');
    expect(read()).toEqual({ enabledMcpjsonServers: ['hex'], sandbox: HEX_SANDBOX });
  });

  it('replaces a different sandbox block and leaves a matching one alone', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ sandbox: { enabled: false } }));
    expect(ensureSandboxConfig(project)).toBe('updated');
    expect(read().sandbox).toEqual(HEX_SANDBOX);
    const before = fs.readFileSync(file, 'utf-8');
    expect(ensureSandboxConfig(project)).toBe('unchanged');
    expect(fs.readFileSync(file, 'utf-8')).toBe(before);
  });

  it('refuses a file that is not valid JSON and leaves it as it was', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{ not json');
    expect(() => ensureSandboxConfig(project)).toThrow(/not valid JSON/);
    expect(fs.readFileSync(file, 'utf-8')).toBe('{ not json');
  });
});
