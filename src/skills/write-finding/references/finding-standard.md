# Finding standard

The one standard for a finding's title, description and recommendation, whatever its source (manual, AI audit, AuditAgent, conformance, prior audit, invariant, another tool's report). These three fields are published verbatim in the client's report. If the project's `CLAUDE.md` or another skill words a rule about finding text differently, this file wins.

## The reader

Write for someone who has read the protocol overview in the report and nothing else: not the code, not the validation memo, not another finding. That reader is either a developer who has to fix the issue or a user who wants to know what it means for them.

- Don't explain what the overview already covers: what the protocol does, its roles, its normal deposit and withdrawal flows.
- Do explain, in a clause, any mechanism the finding depends on that an overview would leave out.

## Use the fewest words that still get the point across

A finding is finished when no sentence can be removed without the reader losing one of these:

1. what is wrong,
2. how it happens, and who can cause it,
3. what it costs, and whom,
4. what direction a fix could take (the recommendation).

Those are the contents, not a paragraph template. One paragraph, the code, and one more paragraph is often enough. State the expected behavior only when the flaw is unclear without it, in one sentence.

After drafting, go through the text sentence by sentence and delete what fails that test. The usual candidates:

- background on the protocol or on a standard;
- proof that the claim holds: call-by-call traces, checks that turned out not to help, paths that were ruled out. The memo holds these;
- consequences that follow from the main impact, and lists of every variant once one is clear;
- arguments for the severity;
- prose that repeats the title, the code block or the recommendation;
- worked examples with numbers. State the relation instead ("a payout above the daily limit"). Constants of the protocol are fine when the finding depends on them.

Short must not mean cryptic. If a cut leaves a sentence that only makes sense to someone who knows the issue, reword the sentence.

## Never say how the issue was found or checked

The report is about the protocol, not about the audit. Leave out:

- PoCs, tests we wrote, test scenarios, fuzzing, simulations and simulated deployments, and every figure that came from them;
- the tool, scanner, skill, agent or teammate that raised it, and the report it came from;
- validation memos, verdicts, confidence, and reasoning about whether it is a duplicate;
- Hex ids (`H-NNN`), other findings by number or title, `.hex/` paths.

Put these in the card's notes (`--notes`) or the memo. The client's own tests may be mentioned only when they are what the finding is about.

An unconfirmed assumption that the impact depends on is not process, so keep it, stated as a fact about the protocol: "This requires the operator to retry refused deposits, which happens off-chain and is not specified."

## Wording

- Name who does what: "any depositor can cancel", not "cancellation is possible".
- Use plain words and full sentences. No coined shorthand, no undefined abbreviations, no term the reader has not met.
- Use one name for one thing throughout.
- No em or en dashes.

**Title:** one plain clause that names the defect or its effect. No ids, no line numbers.

**Recommendation:** one or two sentences of prose, no code. Suggest, don't command: "Consider...", "One option is...", "The team may want to...". The protocol team owns the fix.

## Format

The description is rendered inline after `**Description**:`.

- Short paragraphs, separated by blank lines. No markdown headings and no bold labels (`**Impact**:`). Use a list only for genuinely separate cases.
- Backtick every Solidity identifier. Write functions as `` `functionName(...)` `` with the literal `(...)`; contracts, variables, constants and hex literals in plain backticks. Standard names (ERC-4626, UUPS) stay plain.
- Show the offending code in one minimal fenced ` ```solidity ` block: only the lines needed to see the flaw. Never cite line numbers; they drift.
- Affected files go in the File(s) line (`--file`), not in the prose.

**Code blocks.** Never change the original code. The only additions allowed are `// ....` for omitted lines and `@audit` / `@audit-issue` comments, each on its own line above the affected line, written as a full sentence:

```solidity
// ....
// @audit-issue The rounding favors the caller.
uint256 shares = assets.mulDiv(totalSupply, totalAssets, Math.Rounding.Down);
```

## Example

Too long, with process details:

> The `Vault` contract is an ERC-4626 vault in which users deposit assets and receive shares. Users who want to leave call `requestExit(...)`, which queues an exit, and a keeper later calls `processExits(...)`, which pays the queued exits in order. The expected behavior is that every queued exit is eventually paid.
>
> However, `processExits(...)` pushes the asset to each receiver in a loop. We traced the call and found no `try/catch` around the transfer, and `skipExit(...)` cannot help because it only accepts expired exits. In a simulated deployment with 12 queued exits worth 48,000 USDC, our PoC showed that a single blocklisted receiver reverted the whole batch.
>
> This is a denial of service. Users cannot exit, the queue grows, and trust in the protocol is affected. As it needs no capital, the likelihood is high.

The same finding, to this standard:

> `processExits(...)` pays all queued exits in one loop, so a single failing transfer reverts the whole batch:
>
> ```solidity
> for (uint256 i = head; i < end; i++) {
>     // @audit-issue One receiver that cannot be paid blocks every exit behind it.
>     asset.safeTransfer(exits[i].receiver, exits[i].amount);
> }
> ```
>
> Anyone can queue an exit to an address that the asset's issuer has blocklisted. Exits are paid strictly in order, so no user behind that entry can withdraw until the contract is upgraded.

Recommendation:

> Consider recording a failed transfer as claimable by the receiver and continuing with the next exit.
