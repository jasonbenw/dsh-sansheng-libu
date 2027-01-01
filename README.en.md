# Three Departments and Six Ministries 3.2

[Illustrated walkthrough](docs/DETAIL.md) · [Release](https://github.com/jasonbenw/dsh-sansheng-libu/releases/tag/v3.2.0)

Follow a task from the initial brief to a signed delivery. Compare revisions, review Word comments one at a time, and keep internal records separate from the external package. The top-right conversation panel is now called 君臣密奏. Screenshots use fictional examples.

A multi-agent project-governance and PMP workspace for DeepSeek Harness (DSH) project managers: the Secretariat drafts, the Censor reviews independently, the Department of State Affairs dispatches, and the six ministries execute — connected by a local project ledger, deliverable evidence, and audit records across initiation, planning, review, execution, acceptance, and archive.

Version 3.2 adds optional background progress alerts, recovery guidance and an unread revision filter. It also includes a compact review queue, split-screen reading, direct approval from deliveries, and page-scoped drafts. Save important edits before reloading.

## Features

- Project charter, scope and non-goals, milestones, owners, and acceptance criteria.
- Work-package dispatch, task status transitions, dependency and overdue alerts, deliverable reporting, and project-manager acceptance.
- **Council chat with voice input**: browser Web Speech API for live transcription (primary) plus MediaRecorder audio fallback; results fill the input box in real time and recording state is clearly indicated.
- **Council chat with attachments**: upload via the 📎 button or drag-and-drop; attachments are archived with the message and can be downloaded or deleted.
- **Deliverable attachments**: "Register deliverable" on a task card accepts multiple files; the deliverable list shows attachment chips with download entries and supports deletion. Supported types: document, plan, report, code, test, meeting, file, image, audio.
- **Conversation history**: the council chat lists sessions, loads history, and deletes sessions; a session resumes automatically within the same project so the model can perceive prior context.
- **Fast mode**: a "disable thinking" toggle (on by default) turns off model reasoning and prefers low-latency Flash models, cutting response time from minutes to seconds; it can be switched off independently.
- **PMI knowledge base**: 17 entry files (8 of the ten knowledge areas, 5 process groups, 1 gate checklist, 2 templates, 1 formula sheet), each holding several searchable sections, with keyword search, category filtering, and full-text expansion; also exposed as the `sansheng_pmi_search` model tool.
- Seven built-in Chinese skills: `pmp-charter`, `pmp-wbs`, `pmp-schedule`, `pmp-cost`, `pmp-quality`, `pmp-risk`, and `voice-input`.
- Each ministry can independently configure its model, role prompt, presets, and skills. The Censor only submits a recommend-approve or veto proposal; it never decides on the project manager's behalf.
- Risks, changes, budget versus actual cost, project health, and the operation audit are surfaced together.

### Local models (Bionic)

"Local model" in this plugin means the **on-machine Bionic** service (LM Studio compatible, `127.0.0.1:1235`, provider `bionic`):

- Standalone edicts prefer the host model. Check the target, data transfer and potential charges before confirming. Bionic is optional. Only use trusted local hosts with connection controls enabled.
- See the [agent integration guide](docs/AGENT_INTEGRATION.md) for capability discovery and read-only progress queries. These are DSH tools, with approval reserved for the user.
- Historical local benchmarks below describe one setup, not requirements for installation.

#### Why probing is required

The host agent route attaches a system prompt, tool schemas, and the pi-ai default template to every request. Measured on Bionic, that produces roughly **15K tokens of prefill**; local models with 8K–16K context are dragged down by it and appear to hang with no output.

The plugin therefore does two things for the local channel:

1. **Direct probe** (`src/local-direct-probe.js`): bypasses the host route and asks the local service with a minimal request, so availability can be judged in seconds.
2. **Direct chat** (`src/local-direct-chat.js`): fast mode requests the local channel directly, without tool schemas.

Measured behaviour (`google/gemma-4-12b`, Apple Silicon):

| Scenario | Time | Notes |
|---|---|---|
| Direct probe (say hi, 16 tokens) | **~5 s** | Returns immediately once tools are disabled |
| Chinese reply (768 tokens) | **~190 s** | The reasoning model spends tokens on thinking before the body |

Key constraints and how they are handled:

- gemma is a **tool-use trained model**; without explicitly disabling tool capability it invents tool calls and spins for a long time → probe and chat both pass `tools: []` with `tool_choice: 'none'`.
- Under Bionic 1.2.0 the reasoning level **cannot be switched off at the HTTP layer** (the API ignores `reasoning_effort`, and the loaded instance has no reasoning switch) → output budget is generous, and `pickConclusion()` extracts the conclusion from the end of the thinking as a fallback.
- Output speed is roughly **0.25 s/token** and thinking consumes most of the budget → the local chat output cap is 768 and the timeout is 240 s.
- Bionic runs with `parallel: 1`, so requests queue; a client timeout does not stop the server → the local channel's probe, chat, and dispatch share a serial gate (`src/local-gate.js`), and it **cools down only on failure**, so the next question is not slowed down.
- When the machine is unavailable or times out, the plugin **falls back to the cloud channel** and marks the reply "local unavailable, fell back to cloud".

### Optimizing local models (important)

By default Bionic allocates an enormous context through `autoFitMinContextLength` (120K measured on this machine), so the engine reserves memory in 32K chunks, triggers `Prefill throttled ... usage 7.48GB`, and squeezes `parallel` down to 1. Requests then evict and retry each other.

The plugin provides an "⚡ Optimize local models" button (`src/local-model-config.js`) that calls Bionic's `/api/v1/models/load` to reload the model with an **8192-token context**. Measured effect:

| Metric | Before | After |
|---|---|---|
| Context | 32768 | **8192** |
| Parallelism | 1 | **4** |
| Direct probe | over 70 s (timeout) | **~2 s** |
| Chinese reply | over 160 s | **~60 s** |

> Conclusion: local models suit **offline, minute-scale-latency** scenarios. For second-level responses, load a 3B–7B **text-only, non-reasoning** model in Bionic, or let fast mode use the cloud channel.

### Cloud channels

- `our-free-model`: the host's configured free channel; data leaves the machine.
- `deepseek-account`: uses the DeepSeek account quota and billing.
- Leaving provider/model empty follows the host's default route.

### Fast mode

"Disable thinking in fast mode" is on by default and sets the reasoning-off level for reasoning models (`off` for Bionic, `disabled` for cloud). It can be turned off in **Officials**.

## Workflow

1. Enable this plugin in DSH and open "Three Departments and Six Ministries" from the sidebar.
2. In the role settings, choose a provider, model, and skills for each ministry, and check the responsibility prompts and concurrency limits.
3. Create a project with its business goal, scope, non-goals, acceptance criteria, start and end dates, milestones, and project owner.
4. Review the PMP gate results; once the missing items are filled in, the Secretariat completes the plan, the Censor reviews it independently, and the project manager decides whether to approve or veto.
5. After approval, register work packages by WBS and dispatch them. An executor must submit a result description plus at least one deliverable before the task can enter "pending review"; only project-manager acceptance moves it to "done".
6. Keep registering real progress, cost, quality evidence, risks, and changes; keep the acceptance conclusion and lessons learned at closeout.

Dispatching creates a DSH session and consumes the chosen model's quota or cost. The skills provide management methods; they do not by themselves prove that tests passed, that costs occurred, or that a result was accepted.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/sansheng-api/state` | Ledger, phase, status, roles, PMI quick cards |
| GET | `/sansheng-api/models` | Enumerate the host's available models |
| GET | `/sansheng-api/skills` | Enumerate the host's skills |
| POST | `/sansheng-api/upload` | Multipart attachment upload (kind / refId / file) |
| GET | `/sansheng-api/attachment/list` | List attachments by kind + refId |
| GET | `/sansheng-api/attachment/download` | Download an attachment (path parameter) |
| POST | `/sansheng-api/voice/transcribe` | Multipart audio transcription |
| POST | `/sansheng-api/pmi/search` | PMI knowledge search (query / category / limit) |
| POST | `/sansheng-api/pmi/get` | Read one knowledge entry (id) |
| GET | `/sansheng-api/models/probe` | Test local model availability (?force=1 skips the cache) |
| GET | `/sansheng-api/models/local-config` | Read local model context and parallelism |
| POST | `/sansheng-api/models/optimize` | Reload local models with a target context (free memory pressure, raise parallelism) |
| POST | `/sansheng-api/models/probe-and-apply` | Test local models and switch every ministry to a working one |
| POST | `/sansheng-api/chat/send` | Send a council message (chatId resumes a session, files allowed) |
| POST | `/sansheng-api/chat/history` | Read all messages of one session |
| POST | `/sansheng-api/chat/list` | List sessions (filterable by project) |
| POST | `/sansheng-api/chat/delete` | Delete a session |
| POST | `/sansheng-api/attachment/delete` | Delete an attachment file |
| POST | `/sansheng-api/task/deliverable/remove-file` | Remove a deliverable attachment |

Attachment files live in `~/.dsh/sansheng-liubu-attachments/<kind>/<refId>/`, separate from the ledger.

## Compatibility

| DSH version | Status |
|---|---|
| `0.2.2-rc.5` | ✅ Installed and exercised end to end on this machine |
| `0.2.3-alpha.3` | ✅ Checked item by item against the official upgrade guides and fixed (see below) |

`engines.dsh` is declared as `>=0.2.2-rc.5`. DSH evaluates it with `semver.satisfies(version, range, { includePrerelease: true })`, so the range covers `0.2.2-rc.5` and every later release while **not** accidentally matching the earlier `0.2.2-alpha.2`.

> All panel routes require an active DSH owner session. Keep the host local and enable connection admission.

## Development and verification

```bash
npm ci --ignore-scripts --prefix tests/vendor
npm run check   # syntax check
npm test        # domain model / attachment / knowledge base / front-end render tests
```

Coverage: PMP gates, the task state machine, local model defaults and migration, ledger persistence, multipart Chinese file names, attachment read/write with path-traversal protection, knowledge base search, and real React rendering (19 interface assertions).

Install: in DSH open the **Plugins** page, click **Add plugin**, and enter the npm package name `dsh-sansheng-libu`;
or install from a source checkout with `plugin_manager` `install_bundle`, pointing the target at this plugin directory.

## Model configuration

- **Local provider**: you can pick any local model provider the current DSH host already has configured and available. The model identifier, service address, and availability follow the host configuration — this plugin ships no model runtime.
- **`our-free-model`**: you can pick models under that provider that the host has authorized, reusing its credentials, quota, and billing rules. The plugin does not log you in or create credentials for you.
- Leaving provider/model empty uses the host's default route. Different roles may use different models; check model capability, context window, cost, and data boundary before dispatching.

## Data and privacy

Projects, tasks, role configuration, and the audit ledger are stored on this machine:

```text
~/.dsh/sansheng-liubu.json            # ledger (schema 3)
~/.dsh/sansheng-liubu-attachments/    # attachment files
```

The plugin writes the ledger serially and keeps a version number. Disabling the plugin removes the panel, the API, and dispatching; the original ledger is retained. That file holds project material and model configuration and should be protected as sensitive local data; model reasoning content is sent to the selected provider, so do not commit credentials or confidential material you are not allowed to share.

## PMP gates and approval boundaries

The pre-start gate checks at least: charter and business goal, scope and non-goals, verifiable acceptance criteria, start/end dates and milestones, and the project owner. Passing the automatic check means the fields are present — it does not mean commercial feasibility, quality, or risk has been approved.

- **Censor (门下省)**: checks completeness, feasibility, and risk, lists blockers, and gives a recommend-approve or a veto rationale. It does not do the Secretariat's work for them.
- **Project manager / authorized approver**: decides the charter, the plan, approvals, changes, and final acceptance. An agent cannot sign on their behalf.
- **Executing role**: works from the approved baseline, submits traceable results and evidence, and does not expand scope or declare acceptance on its own.
- **Change control**: a change to the goal, scope, schedule, cost, quality, or risk baseline must record its cause and impact, be approved by an authorized person, and then be versioned. The old baseline and the audit chain are retained; history is never rewritten to hide a deviation.

## Sources and license

This implementation draws its organizational concept and engineering approach from the projects below; the code, skills, and documentation are an original fused implementation:

- [cft0808/edict](https://github.com/cft0808/edict): the three-departments-and-six-ministries multi-agent collaboration concept, MIT License.
- [marsken88/dsh-studio](https://github.com/marsken88/dsh-studio): DSH workspace, kanban, and role-Agent integration ideas, Apache License 2.0.

See [NOTICE.md](NOTICE.md) for attribution and redistribution notes.
