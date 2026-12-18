---
description: 'Write the plain-English guide the Model page opens with: seven chapters from "what is it" to "where it can break", a worked example with real numbers, a glossary, and a normal-flow diagram. For audits initialized before the guide existed, or after the model changed.'
---

# Skill: Explain the protocol

The dashboard's Model page reads as seven chapters, each one level deeper than the last. Their words come from `.hex/model/guide.json`. `/init-audit` writes the guide as part of the kickoff. This skill writes or rewrites it on its own, without re-running the pipeline.

Use `npx --no-install hex …` for every Hex command.

## Steps

1. **Check the model.** If `.hex/model/protocol.json` is missing, stop and tell the auditor to run `/init-audit` first: the guide explains the verified model and cannot exist without it.

2. **Normal-flow diagram.** Read `.hex/model/diagrams/index.json`. If no entry has `type: "flow"`, spawn **one** diagram composer with `{view}` set to `flow`. The prompt is `.claude/skills/init-audit/references/agents/diagram-composer.md`; Glob for it if that path is missing. When it finishes:

   ```bash
   npx --no-install hex diagram build
   ```

   If the spec is invalid, send the error back to the composer (SendMessage) and rebuild.

3. **Guide.** Spawn **one** guide writer with the prompt `.claude/skills/init-audit/references/agents/guide-writer.md`. It writes `.hex/model/guide.json` and runs `npx --no-install hex model validate` until the guide passes. If `guide.json` already exists, tell the writer to replace it: it may keep wording that is still accurate.

4. **Check the worked example yourself.** Recompute each step of `example.steps` from the code's formulas, including rounding. If a number is wrong, send the step and the right number back to the writer and validate again.

5. **Report** in two or three lines: the chapters written, the number of glossary terms, the example's title and step count, and the flow diagram if one was drawn. Close with: `Open the Model page: http://localhost:3000/model` (start the dashboard with `npx --no-install hex dashboard` if it is not running).

Spawn agents with the Agent tool as background calls and wait for each completion notification. Never poll or sleep.
