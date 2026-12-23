---
title: AI review
description: neco review checks the diff of a ticket, the stage or the last commit with the code-reviewer agent.
---

# AI review

```bash
neco review SHOP-1                  # the ticket's branch against its base
neco review --staged                # what you have in the stage
neco review                         # the last commit
neco review SHOP-1 --base develop --assistant claude
neco review SHOP-1 --comment-pr     # and publishes it on the PR
```

Necodemicon gathers the diff (from all the ticket's repos), launches the assistant **with no interface** with the `code-reviewer` agent (the project's if you have it; otherwise, the marketplace's) and:

1. Saves the report in `manifest/reviews/<date>-<ticket>.md`.
2. Comments it on the ticket.
3. With `--comment-pr`, publishes it on the PR with `gh pr comment`.

The assistant only reads: it isn't allowed to edit. Very large diffs are trimmed (150,000 characters) and the report says so.

In the dashboard they're in **Activity → Reviews**. **New review** asks what to look at (your changes, what's staged for the commit or a ticket's branch) and whether to comment it on its pull request.
