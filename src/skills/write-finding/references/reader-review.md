# Reader review

The writer of a finding already knows the issue, so gaps and padding are invisible to them. This step gives the text to someone who does not: one fresh agent that reads it first as a user of the protocol, then as its developer.

Run it after the text is on the card, on every finding that `/write-finding` creates and on every finding whose text changed on its way to Verified.

## 1. Spawn the reader

Spawn **one** new agent with no context from this session (not a fork). For several cards, use one agent for the whole batch.

Paste each finding into the brief: title, severity, file(s), description, recommendation. Paste nothing else: no memo, notes, PoC, source record, or explanation of the issue. If `.hex/overview.md` does not exist, replace the sentence about it with "There is no overview; assume a reader who knows what the protocol does in general terms."

> Review the text of the audit finding(s) below. You are checking whether the text works for its readers, not whether the issue is real. Read `.hex/overview.md` first: readers of the report have read it. Do not open anything else under `.hex/`, any test directory, or any other finding.
>
> **Reading 1, a user of the protocol.** Use only the overview and the finding, and do not open any code yet. Can you tell what can go wrong, who can cause it, and what it means for users or their funds?
>
> **Reading 2, a developer of the protocol.** Now open the affected files. Can you find the flaw, see why it happens, and tell which direction a fix could take? Does the text match the code?
>
> For each finding, return:
>
> 1. **User:** the issue in one sentence, in your own words, from reading 1. Do not revise it after reading 2.
> 2. **Developer:** the issue and its cause in one sentence, in your own words.
> 3. **Unclear:** each phrase that either reader had to guess at or read twice, quoted, with the question it left open and which reader asked it.
> 4. **Wrong:** anything the code contradicts, quoted.
> 5. **Can go:** each sentence or clause that can be deleted with neither reader losing anything, quoted. Include what the overview already says.
> 6. **Process:** any mention of how the issue was found or checked (PoCs, tests written for the audit, simulations and their figures, tools, agents, ids such as `H-012`), quoted.
> 7. **Verdict:** `clear` when 3 to 6 are empty, otherwise `revise`.
>
> Do not rewrite the finding, edit files or run `hex` commands. Do not ask for more detail unless a reader cannot understand the issue without it.
>
> {the finding(s)}

## 2. Revise

Compare both one-sentence restatements with the issue as you know it. If one is wrong or misses the point, the text failed, even when the verdict is `clear`.

Then fix the text under `finding-standard.md`:

- **Unclear:** reword the phrase. Add words only when rewording is not enough.
- **Wrong:** check the code yourself, then correct the text. If the finding itself is wrong, stop and tell the auditor.
- **Can go:** delete it, unless it is one of the four things the standard says a finding must convey.
- **Process:** delete it, or move it to the notes.

Land the result with `npx --no-install hex issue patch`, and act on any warning it prints.

## 3. Read again at most once

If the revision changed more than deletions and small rewording, run the review once more with a **new** agent. Do not loop further: if something is still unclear, show the auditor the text and the open question.

Report the outcome in one line per card, for example: `H-007: reviewed as user and developer, 2 phrases reworded, 1 sentence cut.`

If agents are not available, do both readings yourself, in the same order, and tell the auditor that no independent reader checked the text.
