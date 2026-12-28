import { describe, it, expect } from 'vitest';
import {
  ConfigSchema,
  FindingsSchema,
  EvidenceSchema,
  ComparisonSchema,
  TrackingSourceSchema,
  PriorFindingsSchema,
} from './schema.js';

describe('ConfigSchema', () => {
  it('validates a correct config', () => {
    const config = {
      version: '1.0',
      project: {
        name: 'TestProtocol',
        project_dir: '/path/to/project',
        commit: 'abc123',
        chain: 'ethereum',
        solidity_version: '0.8.20',
        scope: ['src/Vault.sol'],
        exclude: [],
      },
      settings: {
        output_dir: '.solaudit',
        finding_template: 'default',
      },
    };

    const result = ConfigSchema.safeParse(config);
    expect(result.success).toBe(true);
  });

  it('rejects config missing required fields', () => {
    const result = ConfigSchema.safeParse({ version: '1.0' });
    expect(result.success).toBe(false);
  });

  it('applies defaults', () => {
    const config = {
      project: {
        name: 'Test',
        project_dir: '/test',
        commit: 'abc',
        solidity_version: '0.8.20',
        scope: ['src/A.sol'],
      },
      settings: {},
    };

    const result = ConfigSchema.safeParse(config);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.version).toBe('1.0');
      expect(result.data.project.chain).toBe('ethereum');
      expect(result.data.settings.output_dir).toBe('.hex');
    }
  });
});

describe('EvidenceSchema', () => {
  it('validates evidence with required fields', () => {
    const result = EvidenceSchema.safeParse({
      file: 'src/Vault.sol',
      line_start: 10,
      line_end: 15,
    });
    expect(result.success).toBe(true);
  });

  it('accepts optional snippet', () => {
    const result = EvidenceSchema.safeParse({
      file: 'src/Vault.sol',
      line_start: 10,
      line_end: 15,
      snippet: 'uint256 x = 1;',
    });
    expect(result.success).toBe(true);
  });
});

describe('FindingsSchema', () => {
  it('validates a finding', () => {
    const findings = {
      findings: [
        {
          id: 'F001',
          title: 'Test Finding',
          severity: 'High',
          likelihood: 'Medium',
          impact: 'High',
          category: 'Math / Rounding',
          description: 'Test description',
          impact_detail: 'Test impact',
          root_cause: {
            summary: 'Root cause',
            locations: [{ file: 'src/Vault.sol', line_start: 10, line_end: 12 }],
          },
          poc: { status: 'passing', file: 'test/poc/F001.t.sol', validation_memo: null },
          recommendation: 'Fix it',
          references: { external_links: [] },
          created_at: '2025-03-09T15:30:00Z',
        },
      ],
    };

    const result = FindingsSchema.safeParse(findings);
    expect(result.success).toBe(true);
  });
});

describe('ComparisonSchema', () => {
  it('accepts a duplicate with match_signals + reasoning', () => {
    const dup = {
      duplicates: [
        {
          ai_finding: 'solidity-auditor-001',
          matches: 'F001',
          confidence: 'high' as const,
          match_signals: {
            contract: true,
            function: true,
            root_cause: 'same' as const,
            attack_vector: 'same' as const,
          },
          reasoning: 'Same share-inflation attack in Vault.deposit',
        },
      ],
      novel: [],
      rejected: [],
    };
    const result = ComparisonSchema.safeParse(dup);
    expect(result.success).toBe(true);
  });

  it('still accepts old-format duplicates without match_signals', () => {
    const result = ComparisonSchema.safeParse({
      duplicates: [{ ai_finding: 'x-1', matches: 'F001', confidence: 'medium' }],
      novel: [],
      rejected: [],
    });
    expect(result.success).toBe(true);
  });
});

describe('ConfigSchema differential mode', () => {
  const base = {
    version: '1.0',
    project: {
      name: 'P',
      project_dir: '/p',
      commit: 'head',
      solidity_version: '0.8.20',
      scope: ['src/Vault.sol'],
    },
    settings: {},
  };

  it('defaults mode to full for configs written before 0.7.0', () => {
    const r = ConfigSchema.parse(base);
    expect(r.project.mode).toBe('full');
    expect(r.project.diff).toBeUndefined();
  });

  it('accepts a diff config with a previous audit', () => {
    const r = ConfigSchema.parse({
      ...base,
      project: {
        ...base.project,
        mode: 'diff',
        scope_globs: ['src/**/*.sol'],
        diff: { base_commit: 'abc', previous_audit: { kind: 'hex', path: '/old/.hex' } },
      },
    });
    expect(r.project.diff?.previous_audit?.kind).toBe('hex');
  });

  it('rejects an unknown mode', () => {
    expect(
      ConfigSchema.safeParse({ ...base, project: { ...base.project, mode: 'partial' } }).success,
    ).toBe(false);
  });
});

describe('TrackingSourceSchema', () => {
  it('knows the ai-audit and prior-audit sources', () => {
    expect(TrackingSourceSchema.parse('ai-audit')).toBe('ai-audit');
    expect(TrackingSourceSchema.parse('prior-audit')).toBe('prior-audit');
  });
});

describe('PriorFindingsSchema', () => {
  it('parses an imported prior audit', () => {
    const r = PriorFindingsSchema.parse({
      imported_at: '2026-11-03T00:00:00Z',
      source_path: '/old/report.pdf',
      findings: [
        {
          id: 'M-01',
          title: 't',
          severity: 'Medium',
          locations: [{ file: 'src/Vault.sol' }],
          source: 'report',
        },
      ],
    });
    expect(r.findings[0].description).toBe('');
  });
});
