---
description: 'Write a manual issue as a Potential card on the board (pending validation)'
---

# Skill: Write Finding

This skill records an issue the auditor has spotted. It lands on the dashboard's Issues board as a **Potential** card (`status: "pending_validation"`, `source: "manual"`). The auditor promotes it to Verified later, by drag and drop or with `/validate-finding <id>`.

The text is published verbatim in the client's report, so it follows one standard and is read by a fresh reader before the skill finishes:

- [`references/finding-standard.md`](references/finding-standard.md): how the title, description and recommendation are written.
- [`references/reader-review.md`](references/reader-review.md): the review from the user's and the developer's side.

## Step 1: Gather

Read:

- The issue description provided by the auditor. It can point to another tool's report; that report is a source of claims, not of wording.
- The relevant source code. Check the claim and copy snippets from the code, not from a report.
- `<output_dir>/findings.json` and `<output_dir>/tracking.json`, to spot duplicates.
- `<output_dir>/overview.md`, if it exists: what it covers, the finding does not repeat.
- `references/finding-standard.md`, before drafting.

## Step 2: Set the severity

- **Critical**: Direct fund loss or permanent protocol-breaking impact that anyone can trigger with no special conditions.
- **High**: Significant fund loss, privilege escalation, or severe DoS that requires specific but realistic conditions.
- **Medium**: Temporary DoS, griefing with economic cost, or incorrect accounting that compounds over time.
- **Low**: Minor issues with limited economic impact, requires unlikely conditions to exploit.
- **Info**: Gas inefficiency, cosmetic issues, best-practice deviations with no direct security impact.

Cross-reference likelihood and impact before assigning it:

|                       | Low Impact | Medium Impact | High Impact |
| --------------------- | ---------- | ------------- | ----------- |
| **High Likelihood**   | Medium     | High          | Critical    |
| **Medium Likelihood** | Low        | Medium        | High        |
| **Low Likelihood**    | Info       | Low           | Medium      |

**Impact:** High = direct fund loss / permanent state corruption / full bypass of critical access control. Medium = temporary DoS, griefing with cost, incorrect accounting that compounds, or partial access bypass. Low = minor inefficiency, cosmetic, best-practice deviation.

**Likelihood:** High = anyone can trigger with no preconditions; common conditions; profitable. Medium = specific but realistic conditions; moderate setup/timing; economically viable. Low = unlikely conditions; complex multi-step; unprofitable.

The reasoning behind the severity goes in the notes or the memo, not in the description.

## Step 3: Create and fill the card

Persist through the `hex issue` CLI; never hand-edit `findings.json` or `tracking.json`. The CLI allocates the `H-NNN` id and creates both records.

1. **Create it**, with `--file` once per affected file so the **File(s)** line is populated:

   ```bash
   npx --no-install hex issue new --source manual --title "<title>" --severity <Severity> \
     --file src/Foo.sol [--file src/Bar.sol]
   ```

   This prints the allocated id (e.g. `H-007`).

2. **Draft** the description and recommendation to `references/finding-standard.md`, cut them sentence by sentence as it describes, and write each to its own temp file. Then:

   ```bash
   npx --no-install hex issue patch <id> --description-file <desc file> --recommendation-file <reco file>
   ```

   `patch` warns about wording that does not belong in a report. Fix what it flags unless the word is really about the protocol.

3. **Keep the evidence out of the text.** Where the issue came from, PoC paths, measured figures and open doubts go in the notes, which are never published:

   ```bash
   npx --no-install hex issue patch <id> --notes "<source, PoC path, open questions>"
   ```

Hex does not write `@audit-issue` comments into the client's source files. The board is the only place the issue lives.

## Step 4: Duplicate gate

Run `npx --no-install hex issue dedup <id>` on the filled card. On an empty card it finds no functions and misses every duplicate. It finds the exact functions from the description's code block and backticked names, lists existing cards on those functions, and prints the match rules. If a candidate matches under those rules, ask the auditor:

> "This appears to duplicate `<H-NNN>`: \<title\>. Proceed anyway?"

If they say it is a duplicate, record it with `npx --no-install hex issue mark-duplicate <id> --of <H-NNN> …` (signals as the rules describe) and stop. Otherwise continue.

## Step 5: Reader review

Follow `references/reader-review.md`. When this run created several cards, review them in one batch. Then show the auditor the final text of each card with the one-line review outcome.

## After writing

The auditor can:

- Run `/validate-finding <id>` to write a validation memo and generate a PoC; on success the card moves to Verified.
- Drag the card to Verified if no PoC is needed (e.g. a trivial Info issue).
- Copy the card from the board as HackMD, or run `/generate-report` once findings are Verified.

Do NOT run `/validate-finding` automatically; that is auditor-driven.
