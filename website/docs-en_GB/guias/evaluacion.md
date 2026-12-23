---
title: Evaluating agents and prompts
description: Cases with checks to know whether a change to an agent or a prompt makes it better or worse.
---

# Evaluating agents and prompts

An **eval** is a set of cases an agent or a prompt has to solve well. Each case has a task and some automatic checks (with no other AI as the judge).

```bash
neco eval new rev --example code-reviewer      # starts from an example
neco eval new mine --target agent:architect     # or from a skeleton
neco eval list
neco eval run rev [--case sql] [--assistant claude]
neco eval compare rev
```

## Format

`manifest/evals/<name>.yaml`:

```yaml
target: agent:code-reviewer        # or prompt:<name>
description: Finds the security flaws
fixture: fixtures/rev              # folder (relative to the yaml) copied for each case
assistant: claude                  # optional; otherwise, the default one
timeout: 600
cases:
  - name: sql
    task: Review src/users.js
    checks:
      - output_matches: "sql injection"
      - output_contains: "parameteri"
  - name: fix
    task: Fix the injection in src/users.js
    checks:
      - run: node --test
      - file: src/users.js
        contains: "?"
      - file_absent: src/users.js.bak
```

| Check | Passes if |
|---|---|
| `output_contains` | the reply contains the text (case-insensitive) |
| `output_matches` | the reply matches the regular expression |
| `run` | the command ends with code 0 in the case's folder |
| `file` (+ `contains`) | the file exists (and contains the text) |
| `file_absent` | the file doesn't exist |

## How it runs

For each case: a temporary folder with the workspace's installed configuration and the fixture, `git init`, the assistant with no interface and allowed to edit, and the checks. The result is saved in `manifest/evals/results/<name>/<date>.json` with the **fingerprint of the agent or prompt**, so `neco eval compare` shows which cases changed result and whether it was because the resource or the assistant changed.

In the dashboard they're in **Activity → Evaluations**, where you create them, run them and see what has changed since the previous one. `neco doctor` reports the evals whose last run failed.
