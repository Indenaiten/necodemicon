---
title: Secrets
description: Passwords and keys that MCPs, services and scripts use without ending up in git or in the conversation with the AI. Kept on your computer, encrypted in the repository with SOPS, in pass, in Infisical or in OpenBao.
---

# Secrets

:::tip[Looking for your personal passwords?]
Yours (the bank, email, the VPN) go in [Passwords](perfil.md#passwords), with a master password. Secrets belong **to the project**.
:::

The **Secrets** page (Operations group) keeps the passwords and keys needed by the [MCP](mcp.md) connections, the
[services](servicios.md) and the [scripts](scripts.md). They're referred to by name and each process receives the value when it starts:

- `{{secret:GITHUB_TOKEN}}` in an MCP or in the arguments of `neco secrets exec`. With a default value:
  `{{secret:PORT|5432}}`.
- `${GITHUB_TOKEN}` in a Services `compose.yaml`.
- As an environment variable in a script launched **with secrets**.

Once saved, the value isn't shown again: it can only be changed. **Missing** warns you of the ones the project asks for and
you don't have.

## Who can see what

The AI knows the **names**, not the values: Necodemicon doesn't give them to it, and hides them with `***` in what its MCP returns. It
isn't a safe against it: an assistant with permission to run commands does so with your user, so it could
launch a program that printed them. The [permissions](permisos.md) decide which commands it can run without asking you.

## Where they're kept

The project chooses it in **Kept in… → Change**, and it applies to everyone on the project. You can take the existing ones with you: if something
fails halfway, it stays as it was. The ones marked **for all my projects** always stay on your computer.

| Store | When | What it needs |
| --- | --- | --- |
| **Necodemicon** (the default) | You work alone, or each person has their own keys | Nothing. Encrypted with AES-256-GCM in `~/.necodemicon/secrets` |
| **SOPS + age** | The team shares the secrets through git, with no server | SOPS and age |
| **pass / gopass** | You already use pass, with your GPG key | pass, or gopass on Windows |
| **Infisical** | There's a server (theirs or your own) with environments and permissions | Its CLI, with `infisical login` done |
| **OpenBao** | You have an OpenBao (compatible with Vault) | Its CLI, with `bao login` done |

The programs needed are installed from the [Services](servicios.md#programs) catalogue, or with **Install** when choosing
the store.

### With SOPS + age, as a team

1. Whoever starts chooses **SOPS + age**. Their key, `secrets.enc.yaml` and `.sops.yaml` are created. Both files go in git:
   the first is encrypted (the names can be read, the values can't) and the second says who can open it.
2. Another person opens the page, presses **Create my key** and passes on their **public key** (it starts with `age1`). It isn't secret.
3. Someone who already has access presses **Give access**, pastes it and pushes the commit.

Your private key stays on your computer: in `~/.necodemicon/secrets/age.key`, or in SOPS's usual folder if you already had
one. **Make a backup**: without it you won't be able to open the secrets, unless someone else gives you access with a new one. When removing
someone's access, also change the passwords they knew: the old versions are still in git's history.

### With Infisical and OpenBao

Infisical asks for the project's id and the environment (`dev`, `prod`…). OpenBao keeps all the project's in one KV secret
(`necodemicon/<project>` unless you give another path). Names are remembered for a minute so as not to ask the server at every
step; values aren't stored.

:::note
The Infisical CLI receives the value as an argument when saving it, so for an instant it can be seen by any program of
your user that looks at the list of processes.
:::

## In the MCPs

An MCP refers to its secrets with `{{secret:NAME}}` in `args`, `env` or `headers`, or declares them in `secrets: [NAME]`. When
the configuration is applied, the ones that run on your computer are launched with `neco secrets exec`, and the remote ones with secret
headers go through `mcp-remote`: that way the generated `.mcp.json`, which the AI can read, never carries the value.

## Keeping them out of git

**Protect them** installs a hook that checks each commit and stops it if it carries something that looks like a key. **Check the commit**
does the same with what you already have staged. It recognises the most common
keys (AWS, GitHub, GitLab, Anthropic, OpenAI, Google, Slack, Stripe, JWT, private keys, addresses with a password),
`.env` files and the exact values of your secrets. If it's mistaken: `git commit --no-verify`.

Besides, `neco init` leaves `.env`, `.env.*` (except `.env.example`) and `*.pem` in the `.gitignore`.

## From the terminal

```bash
neco secrets list                          # names, never values
neco secrets set GITHUB_TOKEN              # asks for the value without showing it
neco secrets set NPM_TOKEN --global        # for all your projects
neco secrets exec -- pnpm dev              # the command receives them as environment variables
neco secrets exec --only DB_URL -- psql {{secret:DB_URL}}
neco secrets where                         # where they're kept and whether it's ready
neco secrets use sops --migrate            # changes store and takes the existing ones along
neco secrets protect                       # checks each commit
```
