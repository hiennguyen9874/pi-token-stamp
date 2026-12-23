# pi-token-stamp

Pi extension that adds a dim, right-aligned row after each message: context used so far, percentage of the
context window, and the tokens that message took.

```text
hello there
                                    context ~1.3k/10k (13.5%) · message ~3

read a.txt
              context ~7.4k/10k (74.2%) · message 120 · 1 tool result ~300

Mock reply.
                                    context 7.6k/10k (76.2%) · message 120
```

Expanding the transcript (`Ctrl+O`) adds the request breakdown and the session total:

```text
                     input 3.5k · cache read 4k · cache write 0 · output 120
                                                         session total 22.4k
```

## Install

```bash
pi install git:github.com/hiennguyen9874/pi-token-stamp   # add -l for the current project only
pi -e git:github.com/hiennguyen9874/pi-token-stamp        # try it once
```

## What the numbers mean

| Field | Meaning |
|---|---|
| `context` | Context size at that row, from the same source as Pi's footer. The percentage turns yellow above 70% and red above 90%. |
| `message` | Assistant: output tokens reported by the provider, including reasoning. User: estimate. |
| `tool result` | Estimated size of the tool results in that turn. |
| `session total` | All tokens processed on the current branch. Context re-sent with each request counts every time, so this exceeds `context`. |

- `~` marks an estimate (Pi's characters / 4 heuristic). Providers report usage per request, not per user message
  or tool result. Failed and aborted responses are estimated too.
- `context ?` means the size is unknown until the next response after a compaction.
- An assistant message that calls tools is stamped after its tool block, together with the tool results.

Rows are session entries: they survive `/reload` and resume, and are never sent to the model.
Messages from before the extension was loaded get no row. Rows are only written in the interactive TUI.

## Development

```bash
npm install
npm run typecheck
npm test
```
