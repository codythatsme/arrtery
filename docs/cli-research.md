# What to borrow from Anomaly’s CLIs

Research for the [arrtery CLI proposal](cli.md) · 29 December 2026

The most useful test of these designs was a small request. Change the quality of films, leave shows alone and tell me what changed. An agent needs to find the command, learn the valid choices, preserve the other settings and verify the result. A second test was to remove a title **without** removing its files. The difference between two nearly identical commands matters there.

Twenty DeepSeek reviews covered 17 public [Anomaly projects](https://github.com/orgs/anomalyco/repositories). Deadbolt, the Blood compiler and Bloodshot each got two independent passes. Each remaining project got one. The links point to the inspected commits, dated 12–29 December 2026. These are observations from code, docs and tests, followed by our design judgments for arrtery. We did not run these projects or measure agent success rates.

## Three designs worth studying closely

### Deadbolt

**1. Let the command explain what it needs.** [Deadbolt’s command definitions][deadbolt-commit-help] put input options and failure behaviour in the help. [Its launcher][deadbolt-commit-launch] can choose the desktop app when started outside a terminal. The first choice saves a trip to the manual. The second makes sense for an app icon, but a shell agent should be able to discover arrtery without opening a window or starting a service. Give bare `arrtery` one meaning everywhere.

**2. Let the agent name a secret’s destination.** [Deadbolt’s command guide][deadbolt-commit-handoff] describes both passing a value by reference and the limits of masking a child’s output. [The agent tools][deadbolt-commit-tools] separate metadata from access to values. For arrtery, let the caller name a field and a file descriptor. Return whether a value is set. Send a newly issued key straight to its destination. This works with different secret managers and keeps values out of the conversation. It also means a successful key creation needs a writable destination up front.

### Blood compiler

**3. Give the first screen a budget.** Blood has an [everyday view and a grouped reference][blood-commit-help]. It [tests the line budget and focused help][blood-commit-budget] and [checks that advertised flags parse][blood-commit-parser]. That matters when a command grows. Give arrtery a short root, a complete index and focused help generated from the same command descriptions. Test all three. Leave individual extension fields out of the root.

**4. Render the same failure twice.** Blood separates [exit classification][blood-commit-exits] from [typed diagnostic fields][blood-commit-json]. A message can improve without breaking a caller. Preserve arrtery’s server error code, field and explanation, then add the specific command that would help. Distinguish a missing login from a refused operation. They demand different responses from an agent.

### Bloodshot

**5. Teach a workflow in a few steps.** The [Bloodshot skill][bloodshot-commit-workflow] sends the reader from a small search to inspection and verification. The [project schema command][bloodshot-commit-schema] lets a caller ask for an index or one section. An agent changing a single field needs one command’s schema and one live form. Put a complete, working example next to that form. Don’t make installing a skill a condition of using the CLI.

**6. Decide who owns the output stream.** [Probe][bloodshot-commit-probe] offers a single JSON object. [Preview][bloodshot-commit-preview] exchanges lines, and [render progress][bloodshot-commit-progress] goes to standard error. A consumer can read the final object without filtering progress messages. Give arrtery a single-result format, a separate event format and an explicit file destination for images. Reject incompatible flags before doing work.

## Fourteen further checks

| Review | Evidence from the project | Decision for arrtery |
|---|---|---|
| 7 · Isocast | [One engine and revisioned setup][isocast-commit-engine] back several clients. [`api spec`][isocast-commit-spec] can list method names or print the protocol. | Make the running server authoritative. Compare revisions when saving. A protocol listing helps discover gaps, but parity requires a usable command for each action. |
| 8 · Baku | [`commands`, `describe` and `search`][baku-commit-registry] give several ways into one registry. | Let an agent search help for a task such as “replace disk”, then fetch only the matching command’s input and output schemas. |
| 9 · Darkline | [Output checks][darkline-commit-overwrite] detect a path that would overwrite input. [The report writer][darkline-commit-output] protects binary stdout. | Require an explicit file policy on removal. Keep poster bytes and key material out of JSON. Check destinations before creation. |
| 10 · Flicks | [Client selection][flicks-commit-target] asks which server when several are paired. A name or key can select one. | Always show the target with a change. Use an explicit server URL and server-scoped IDs. Never pick the first matching display name. |
| 11 · Crypt | [`inboxctl help GROUP --json`][crypt-commit-help] shares a registry with tool discovery. [Actions carry a scope and revision][crypt-commit-scope]. | Let help reveal types, effects and access. Keep title, unit and offer IDs distinct. A new inspection must invalidate stale decisions when their scope changes. |
| 12 · Switchblade | Compare [the advertised modes][switchblade-commit-help] with [the parser][switchblade-commit-modes]. It recognises additional modes such as quicklinks. | Ask the server which connections and fields it supports. Test that each option ID can be submitted. A second hand-maintained list goes stale. |
| 13 · Spaceman | [Settings keys][spaceman-commit-fields] and [typed values][spaceman-commit-values] let validation name acceptable choices. | Offer typed flags for stable sections. Only extension-defined fields need a general key and value syntax. Reuse the server’s validation. |
| 14 · Thermite | [The design][thermite-commit-plan] gives a reviewed plan a precise meaning. Applying it depends on the state it describes. | Bind consequential changes to the exact effects reviewed. A normal preference edit should still take one command. Machine output never grants consent. |
| 15 · Thorn | [Command guides][thorn-commit-examples] carry examples alongside the usage. [An unknown word][thorn-commit-errors] gets a correction only when one match stands out. | Suggest a valid path. Never execute a spelling correction. Keep examples in the same table as the parser. |
| 16 · Tear | [A verdict][tear-commit-result] maps to both a name and an exit code, including an inconclusive result. | Distinguish a refused write from one whose response was lost. The latter needs reconciliation before any retry. |
| 17 · OpenCode | [Server URL handling][opencode-commit-urls] treats loopback differently from remote hosts and rejects embedded credentials. | Attach to a named server. Use HTTPS off loopback. Keep the listen address separate and refuse redirects. |
| 18 · Strobe | [Its command contract][strobe-commit-contract] derives flag help, separates results from progress and distinguishes repeatable flags from mistakes. | Return a bounded page with a cursor. Reject conflicting scalar flags. Keep result IDs usable by the next command. |
| 19 · Nightmail | [The SDK CLI][nightmail-commit-sdk] concentrates on upload and migration. [The dashboard has a wider API][nightmail-commit-dashboard]. | Having an API or SDK alone leaves CLI gaps. Check actual UI actions, including choices that share one endpoint and files outside the JSON client. |
| 20 · Bpack | [Its Blood entry point][bpack-commit-entry] parses options, selects the operation and renders its result. The [library boundary][bpack-commit-library] keeps the engine independent. | Ship the client in the installed Blood executable. Leave the business rules where the web app already exercises them. |

## Where the examples disagree

- **Local access.** A desktop tool can own its files. Two clients of a running media server need the same permissions, queue and change notifications. Keep arrtery’s offline recovery commands separate and never fall back to opening its database on a connection error.
- **How much to expose.** A generic method caller gives reach quickly. It also asks every caller to understand which fields a replacement write erases. Require named commands for every action and generate their machine help. No raw HTTP command counts toward parity.
- **When to ask.** A noninteractive process must never hang or treat a missing terminal as permission. Make the necessary choice part of the input and return a review step for changes that can lose data.
- **What to print.** Some tools split failures and results across streams. We chose one JSON document on stdout for either outcome so a caller can always decode one channel, including for usage errors. The exit status still works in a plain shell.

The [proposal](cli.md) turns these choices into a user contract. The [command map](cli-commands.md) applies them to the current app.

[deadbolt-commit-help]: https://github.com/anomalyco/deadbolt/blob/c67d347fd0fee728a179563f541003cfe674fce7/crates/cli/src/main.rs#L57-L106
[deadbolt-commit-launch]: https://github.com/anomalyco/deadbolt/blob/c67d347fd0fee728a179563f541003cfe674fce7/crates/cli/src/main.rs#L644-L663
[deadbolt-commit-handoff]: https://github.com/anomalyco/deadbolt/blob/c67d347fd0fee728a179563f541003cfe674fce7/docs/secrets.md#L1-L50
[deadbolt-commit-tools]: https://github.com/anomalyco/deadbolt/blob/c67d347fd0fee728a179563f541003cfe674fce7/crates/cli/src/mcp.rs#L1-L23
[blood-commit-help]: https://github.com/anomalyco/blood/blob/a9523928f4602d01763325037aed156554f28207/compiler/drive/cli_parse.blood#L1338-L1375
[blood-commit-budget]: https://github.com/anomalyco/blood/blob/a9523928f4602d01763325037aed156554f28207/compiler/drive/cli_parse_tests.blood#L769-L792
[blood-commit-parser]: https://github.com/anomalyco/blood/blob/a9523928f4602d01763325037aed156554f28207/compiler/drive/cli_parse_tests.blood#L1548-L1585
[blood-commit-exits]: https://github.com/anomalyco/blood/blob/a9523928f4602d01763325037aed156554f28207/compiler/diag/render/render.blood#L14-L32
[blood-commit-json]: https://github.com/anomalyco/blood/blob/a9523928f4602d01763325037aed156554f28207/compiler/diag/render/json.blood#L1-L78
[bloodshot-commit-workflow]: https://github.com/anomalyco/bloodshot/blob/b4c5e7c2e191a9b897474bae6145c380373ad575/skills/bloodshot/SKILL.md#L11-L26
[bloodshot-commit-schema]: https://github.com/anomalyco/bloodshot/blob/b4c5e7c2e191a9b897474bae6145c380373ad575/src/project/cli/help.blood#L41-L54
[bloodshot-commit-probe]: https://github.com/anomalyco/bloodshot/blob/b4c5e7c2e191a9b897474bae6145c380373ad575/src/host/measure/probe_cli.blood#L46-L58
[bloodshot-commit-preview]: https://github.com/anomalyco/bloodshot/blob/b4c5e7c2e191a9b897474bae6145c380373ad575/src/project/render/preview_cli.blood#L223-L227
[bloodshot-commit-progress]: https://github.com/anomalyco/bloodshot/blob/b4c5e7c2e191a9b897474bae6145c380373ad575/src/project/render/metal_exec.blood#L139-L142
[isocast-commit-engine]: https://github.com/anomalyco/isocast/blob/d62c453c0984dd97ea8dceb0a07b8bda400adb8e/docs/architecture.md#L17-L27
[isocast-commit-spec]: https://github.com/anomalyco/isocast/blob/d62c453c0984dd97ea8dceb0a07b8bda400adb8e/crates/isocast-cli/src/main.rs#L1589-L1611
[baku-commit-registry]: https://github.com/anomalyco/baku/blob/4d2e89e8daffeea80676bcd724b1e1a7e733eb8b/crates/ba-cli/src/registry_cmds.rs#L236-L473
[darkline-commit-overwrite]: https://github.com/anomalyco/darkline/blob/18c8e6ff50a37f76b24c7626c13cd5f680bfdced/apps/cli/src/write.rs#L74-L123
[darkline-commit-output]: https://github.com/anomalyco/darkline/blob/18c8e6ff50a37f76b24c7626c13cd5f680bfdced/apps/cli/src/write.rs#L250-L259
[flicks-commit-target]: https://github.com/anomalyco/flicks/blob/251a49ed9ef31e51b6e7209c62eca935d6b433df/crates/server/src/cli_client.rs#L290-L303
[crypt-commit-help]: https://github.com/anomalyco/crypt/blob/20f65cd26f069021614217d236d3131610694d8f/docs/api.md#L519-L541
[crypt-commit-scope]: https://github.com/anomalyco/crypt/blob/20f65cd26f069021614217d236d3131610694d8f/docs/api.md#L378-L388
[switchblade-commit-help]: https://github.com/anomalyco/switchblade/blob/732f667d2d6c6e4aa8c9fcf114866cbc419328c9/src/cli_args.blood#L94-L101
[switchblade-commit-modes]: https://github.com/anomalyco/switchblade/blob/732f667d2d6c6e4aa8c9fcf114866cbc419328c9/src/control/control.blood#L64-L89
[spaceman-commit-fields]: https://github.com/anomalyco/spaceman/blob/56b237b8ce69c5cdbfb22d39a46423e6abd78010/src/cli/config.rs#L78-L109
[spaceman-commit-values]: https://github.com/anomalyco/spaceman/blob/56b237b8ce69c5cdbfb22d39a46423e6abd78010/src/cli/config.rs#L416-L479
[thermite-commit-plan]: https://github.com/anomalyco/thermite/blob/568c2e78696ff20ace2ce691a8c0842c0184f04a/docs/design/v3/design.md#L133-L142
[thorn-commit-examples]: https://github.com/anomalyco/thorn/blob/09cbc7b63f8d21a33768423d40206fd404f372fa/cli/ui.blood#L101-L118
[thorn-commit-errors]: https://github.com/anomalyco/thorn/blob/09cbc7b63f8d21a33768423d40206fd404f372fa/cli/ui.blood#L169-L224
[tear-commit-result]: https://github.com/anomalyco/tear/blob/96256a5a410053f27f00b4ce3f0c6c0f8bc88531/crates/tear-cli/src/output.rs#L7-L34
[opencode-commit-urls]: https://github.com/anomalyco/opencode/blob/73a69a19500ca00e7591c4f2a6c6f381e29063a7/packages/cli/src/services/service-urls.ts#L4-L24
[strobe-commit-contract]: https://github.com/anomalyco/strobe/blob/ded12958992176de6e4027ad1495f6b665384fc5/SPEC.md#L308-L322
[nightmail-commit-sdk]: https://github.com/anomalyco/nightmail/blob/49d58500d8c077987339f3092be69bcb4b6a1d75/sdk/src/cli.ts#L10-L36
[nightmail-commit-dashboard]: https://github.com/anomalyco/nightmail/blob/49d58500d8c077987339f3092be69bcb4b6a1d75/api/src/docs/dashboard-reference.ts#L1-L24
[bpack-commit-entry]: https://github.com/anomalyco/bpack/blob/1b916d47e8befbac98a46b037a7fa7971597f119/apps/cli/main.blood#L200-L267
[bpack-commit-library]: https://github.com/anomalyco/bpack/blob/1b916d47e8befbac98a46b037a7fa7971597f119/README.md#L46-L60
