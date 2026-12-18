import { Command } from 'commander';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../core/logger.js';
import { copySkillsToClaudeFormat, getClaudeSkillsDir } from '../core/skills.js';
import { ensureMcpConfig } from '../core/mcp-config.js';
import { ensureSandboxConfig, SANDBOX_REQUIREMENTS } from '../core/sandbox-config.js';

export const claudeCommand = new Command('claude')
  .description('Copy skill files to .claude/skills/ for Claude Code discovery')
  .option('--project <dir>', 'Project directory (default: cwd)')
  .option('--keep-custom', 'Skip existing skill files instead of overwriting')
  .option(
    '--sandbox',
    "Run Claude Code's Bash sandbox in this project (written to .claude/settings.local.json)",
  )
  .action(async (opts) => {
    try {
      const projectDir = path.resolve(opts.project ?? process.cwd());

      if (!fs.existsSync(projectDir)) {
        throw new Error(`Project directory not found: ${projectDir}`);
      }

      const claudeSkillsDir = getClaudeSkillsDir(projectDir);

      // Warn about legacy skills directory
      const legacyDir = path.join(projectDir, '.hex', 'skills');
      if (fs.existsSync(legacyDir)) {
        logger.warn(`Legacy skills directory found at .hex/skills/`);
        logger.warn(`Skills now live in .claude/skills/ — you can remove the legacy directory.`);
      }

      const result = copySkillsToClaudeFormat({
        targetDir: claudeSkillsDir,
        keepCustom: opts.keepCustom,
      });

      const total = result.updated + result.added;
      logger.success(`Copied ${total} skills to .claude/skills/`);
      const mcp = ensureMcpConfig(projectDir);
      if (mcp !== 'unchanged') {
        logger.success(
          `Registered the Hex MCP server in .mcp.json (${mcp}); Claude Code asks you to approve it once.`,
        );
      }
      if (opts.sandbox) {
        const sandbox = ensureSandboxConfig(projectDir);
        if (sandbox !== 'unchanged') {
          logger.success(
            `Turned on the Claude Code sandbox in .claude/settings.local.json (${sandbox}).`,
          );
        }
        logger.info(SANDBOX_REQUIREMENTS);
      }
      logger.info('');
      logger.info('Skills are now available as native Claude Code slash commands.');
      logger.info('Open Claude Code and type / to see them (e.g., /init-audit).');
      logger.info('');
      logger.info('Next steps:');
      logger.dim('  claude             # Open Claude Code');
      logger.dim('  /init-audit        # Initialize and run the full analysis pipeline');
    } catch (err) {
      logger.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });
