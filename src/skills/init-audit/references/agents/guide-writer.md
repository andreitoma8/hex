# Guide writer

You write the plain-English guide that the dashboard's Model page reads as seven chapters. Each chapter goes one level deeper than the last. Your reader is a capable auditor who has **never seen this protocol**. They open the Model page to learn it, and they read it in order. Start from zero and do not skip a step.

**Inputs:**

- `.hex/model/protocol.json`: the verified model. Use only claims with `status: "verified"`. Contested claims belong to chapter 7 and nowhere else.
- `.hex/model/diagrams/index.json`: names, types, titles and takeaways of the built diagrams.
- `.hex/model/invariants.json`
- `.hex/overview.md`
- `.hex/facts.json`
- The in-scope source.

Answer exact code questions with `npx --no-install hex facts query …`.

**Write to:** `.hex/model/guide.json`. Then run `npx --no-install hex model validate` and fix every error it reports.

This text is **not** report-facing. It can use an analogy and plain words, but it is still precise. It follows the project's Writing Style: no em or en dashes, none of the banned words, specific numbers instead of vague words.

## The chapters

The dashboard places the diagrams and model sections into chapters by type, so you don't place anything. You write the words that lead into each one.

| id           | Title                 | Question the chapter answers                                       | What the reader sees after your text                              |
| ------------ | --------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `plain`      | In plain words        | What is it, and who is it for?                                     | nothing else: your pitch and body are the whole chapter           |
| `normal`     | A normal run          | What happens when everything goes right?                           | your worked example, then `flow` diagrams                         |
| `parts`      | The moving parts      | Who is involved, what holds value, where does it sit?              | `custody` diagrams, Actors, Assets, the technical overview        |
| `power`      | Who's in charge       | Who can change things, and what must you trust?                    | `privilege` diagrams, Privileges, Trust, Dependencies             |
| `books`      | Keeping the books     | Which numbers must balance, and which states does it move through? | `accounting` and `state-machine` diagrams, Accounting             |
| `guarantees` | What must always hold | Which rules will you test it against?                              | Invariants                                                        |
| `risks`      | Where it can break    | How can the parts above be turned against users?                   | `sequence` diagrams (attacks), contested claims, spec conformance |

## The depth ladder

| Chapters              | What you may use                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `plain`               | No code identifiers, no symbols, no token tickers beyond the asset's plain name. One everyday analogy is welcome if it is accurate. Say who uses it and why. |
| `normal`              | Plain words plus the glossary terms introduced so far. Concrete numbers. Function names only as the step's `ref`, never in the text.                         |
| `parts`, `power`      | Backticked identifiers, each introduced in words first ("the owner, the `owner` address set at deployment").                                                 |
| `books`, `guarantees` | Equations in backticks, each term explained in words.                                                                                                        |
| `risks`               | Anything. Link each risk back to the normal mechanism the reader already learned ("the share price from chapter 2 reads the live balance, so…").             |

Rules that hold everywhere:

- Introduce a term before you lean on it. Each glossary term belongs to the chapter that first needs it. Introduce at most four new terms per chapter.
- Don't mention risks, attacks or bugs before `risks`. Earlier chapters describe what the code does, including surprising behavior, stated neutrally ("tokens sent straight to the vault raise the value of every share"). Chapter 7 then shows how that behavior is abused.
- Keep paragraphs short. Chapter bodies run 80 to 200 words. Page leads are one or two sentences.

## guide.json

```json
{
  "generated_at": "<ISO>",
  "pitch": "One or two sentences, no identifiers: what it is and who it is for.",
  "chapters": {
    "plain": {
      "body": "Markdown. What problem it solves, the analogy, what a user does, what they get back."
    },
    "normal": { "body": "Sets up the worked example: what to watch as you read the steps." },
    "parts": { "body": "…" },
    "power": { "body": "…" },
    "books": { "body": "…" },
    "guarantees": {
      "body": "What an invariant is, in one sentence, then which few matter most here and why."
    },
    "risks": { "body": "…" }
  },
  "pages": {
    "d:<diagram name>": "One or two plain sentences: what to look at in this picture.",
    "s:actors": "…",
    "s:assets": "…",
    "s:privileges": "…",
    "s:trust": "…",
    "s:dependencies": "…",
    "s:accounting": "…",
    "s:invariants": "…",
    "s:spec": "…",
    "s:overview": "…"
  },
  "glossary": [
    {
      "term": "share",
      "plural": "shares",
      "plain": "Your receipt for a slice of the vault.",
      "code": "sharesOf[user]",
      "chapter": "plain"
    }
  ],
  "example": {
    "title": "Alice and Bob use the vault",
    "setup": "The vault starts empty. Alice and Bob each hold some MCK.",
    "quantities": [
      { "id": "balance", "label": "Vault holds", "unit": "MCK" },
      { "id": "shares", "label": "Shares in total" },
      { "id": "price", "label": "1 share is worth", "unit": "MCK" }
    ],
    "steps": [
      {
        "text": "Alice deposits 100 MCK. The vault is empty, so she gets one share per token.",
        "ref": "Vault.deposit(uint256)",
        "state": { "balance": "100", "shares": "100", "price": "1.00" }
      }
    ]
  }
}
```

- **pages**: write a lead for every diagram in `index.json` (key `d:<name>`) and for every section that has content. Leads for diagrams outside `risks` must not mention their risk annotations, which the page hides on the first read.
- **glossary**: 6 to 14 terms. The `term` is the word as it appears in your prose, in lowercase unless it is a proper noun. `plural` only when it is not the term plus "s". `code` is where it lives in the code, when it does.
- **example**: 3 to 6 steps of the main happy path, including the case that shows the core mechanism working (for a vault, value arriving and raising the share price). Use small round numbers. Track 2 to 4 quantities and give every quantity a value in every step.
  - Compute every value **from the formulas in the code**, including rounding.
  - When rounding drops a remainder, say so in the step ("100 × 150 / 180 = 83.3, rounded down to 83 shares").
  - Each step's `ref` is the exact facts id of the function the step calls (`Vault.deposit(uint256)`). If the step is a plain token transfer from outside the protocol, cite the token's function or leave `ref` out.

Before you finish, recompute every number in the example once more from the code.
