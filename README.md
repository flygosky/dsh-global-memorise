# dsh-global-memorise

A DeepSeek Harness (`dsh`) plugin that adds a **Global memory** panel to the left sidebar. It holds three **independent** trigger rules; when a user message matches one, that rule's action is injected into that turn.

English | [中文](README.zh.md)

![Global memorise](assets/icon-512.png)

## What it does

| Capability | One field | The other field |
| --- | --- | --- |
| Keyword | a trigger keyword (`233`) | the action to run (`answer only, do not touch this machine`) |
| Task request | a trigger phrase (`explain this code`) | the action (`explain the code step by step, in detail`) |
| Person name | a trigger name (`Alice`) | the action (`answer in Alice's voice`) |

- Each capability has its own enable switch and **its own save button**; saving one never rewrites the other two.
- Matching is a case-insensitive substring test. Every matching capability is injected; a message that matches two gets two reminders. No combination logic.
- A message triggers a given capability at most once.

## Scope: a rule applies to the message that matched it

Each reminder states its own scope, and the plugin also injects an **expiry reminder** once a capability stops matching:

```
[global-memorise / person] This message did not match the trigger "Alice".
That capability applies only to the message that matched it. Return to default
behaviour this turn: do not keep the persona, tone, extra steps, or execution
boundary injected earlier.
```

So after "Alice, hello", a following "what time is it" no longer answers in Alice's voice. The expiry reminder fires once per capability, not on every turn.

## "Answer only" means "do not touch this machine", not "disable tools"

When an action contains phrasing such as `answer only`, `do not act`, or `read only`, the plugin appends an execution boundary:

- **Allowed, and expected:** read-only lookup tools to establish facts — `web_search`, `web_fetch`, `read`, `grep`, `glob`, directory listing, `cordis_inspect_*`.
- **Not allowed:** changing this machine or starting long-running work — writing/editing/deleting files, applying patches, running commands (`bash`, `pwsh`, `terminal`), killing processes, installing or removing packages, spawning subagents / workflows / scheduled tasks.
- The goal is a faster answer: look it up if needed, then state the conclusion.

This is a prompt-level constraint; the plugin does not take tools away (see Limitations).

## Install

```
dsh plugin --profile <profile> add dsh-global-memorise
```

Or from the app: **Settings → Plugins → Add plugin**, type `dsh-global-memorise`, install, then enable. Restart the host (or disable/enable the bundle) so the Host half loads.

From a local checkout of this repository:

```
dsh plugin --profile <profile> add <path-to-this-directory>
```

## Configuration

The panel writes `~/.dsh/global-memorise/config.json`, created on first save and read again after a restart:

```json
{
  "keyword": { "enabled": true,  "trigger": "233",              "action": "answer only, do not touch this machine" },
  "task":    { "enabled": true,  "trigger": "explain this code", "action": "explain the code step by step" },
  "person":  { "enabled": false, "trigger": "Alice",             "action": "answer in Alice's voice" }
}
```

Panel route (loopback only in the shipped configuration):

- `GET /dsh-global-memorise/api` → `{ config, path }`
- `POST { "section": "keyword", "value": { enabled, trigger, action } }` → updates that section only
- `POST { "config": { keyword, task, person } }` → replaces the whole document

## How a match is delivered

On the `agent/pre-step` waterfall the plugin appends one `user`-role message (`source.kind = "global-memorise"`) after the downstream decision:

```
<system-reminder>
[global-memorise / keyword] This message matched the trigger "233".
The action this capability requires: answer only, do not touch this machine
Scope: this message's reply only. It does not apply to later messages that do
not match, and it is not a session-wide persona or rule.
This is a standing preference the user set and enabled in the Global memory panel.
【Execution boundary: answer only, do not touch this machine】
...
</system-reminder>
```

The message is durable and model-visible, survives a session reload, adds no custom session event type, and requires no change to DSH source.

## Verify

```
node verify.mjs
```

Expected `RESULT: PASS`. The script uses a temporary home directory, so it never reads or writes your real config. It covers: three independent matches in one message, `startsRequestSeries` preserved, the answer-only boundary both allowing lookups and forbidding machine changes, per-message scope, dedupe on replay, expiry reminders, and isolation between agents.

## Limitations

- **No official per-message "disable the agent" interface.** The execution boundary is an injected reminder; tools are not actually removed, so a model could still overstep. Hard enforcement needs a DSH interface for restricting a toolset per message (`ctx.tools.restrict` currently works per agent only).
- The panel talks to the Host over a fixed HTTP route, because the official `ctx.remote.*` namespaces are fixed at build time and cannot be extended by a local bundle. The route does not check the origin — it is meant for a loopback-only host.
- Only `source.kind === "user"` messages match: real human input. Plugin injections and subagent relays do not.
- Trigger matching is substring containment: no regular expressions, no multi-rule mapping, no import/export.
- The dedupe set and the "currently on" state live in memory and clear on restart.
- Changing `index.js` is a Host change: disable and re-enable the bundle (or restart DSH) for it to take effect. Refreshing the page only reloads the panel UI.

## License

MIT
