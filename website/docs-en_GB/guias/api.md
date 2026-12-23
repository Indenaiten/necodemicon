---
title: API, the OpenAPI specifications
description: Browsable documentation of the project's OpenAPI and Swagger specifications, tests against the API and an editor with warnings as you type.
---

# API

The **API** page (in the Code group) shows the **OpenAPI 3.x** and **Swagger 2.0** specifications of the project and
its apps, as browsable documentation, lets you **try** each operation against the API and **edit them** with warnings
as you type. You don't need Swagger UI or any other program.

![An API from the inside](/img/guias/en/api.webp)

## Which specifications it finds

It looks in the project (without going into `node_modules`, `dist`, `build`, `.git` and the like) for YAML or JSON files:

- called `openapi`, `swagger`, `api` or `spec` (`openapi.yaml`, `swagger.json`…) or ending in `.openapi.yaml` or
  `.swagger.json`;
- or any `.yaml` or `.json` inside an `api/`, `docs/`, `spec/`, `openapi/` or `swagger/` folder;

and that start like a specification (`openapi: 3…` or `"swagger": "2.0"`).

## Several APIs

Each one is a **card** (or a row, in the list view) with its version, how many operations it has, which app it belongs to and whether it has
errors. They can be searched, filtered and sorted, and you go into whichever you want. **New API** creates one with an example (`GET /health`) to
start with. In **⋯** you rename it, copy it (from YAML to JSON too) or delete it.

## Documentation

- At the top, the title, the version, the description, the contact and the licence. If the specification has errors, a warning
  takes you to the editor.
- The **operations**, grouped by tag and with a colour per method. Opening one shows its parameters (with type,
  allowed values, defaults and limits), the request body and the responses, each with its **schema**
  (expandable, following the `$ref`s) or an **example** (the specification's or one generated from the schema).
- A padlock marks the ones that need authorisation; deprecated ones are crossed out.
- At the end, all the **schemas** in `components.schemas` (or `definitions` in Swagger 2).
- **Search operations** filters by path, method, summary, `operationId` or tag.

## Testing

Each operation's **Test** tab fills in the address with the **server** chosen at the top (the ones in `servers`), lets you
type the parameters and the body (it starts with an example generated from the schema) and **Send** shows the code, the
time, the headers and the response (formatted if it's JSON).

- The request goes out **from Necodemicon**, not from the browser, so there are no CORS problems.
- For security it only calls **this computer** (`localhost`, `127.0.0.1`, `*.localhost`, `*.test`) or the servers
  declared by the specification itself in `servers`.
- The **authorisation** (a token, sent as `Bearer`, or `Basic …`) is kept only in that browser tab and
  forgotten when you close it.

## Editing

There are two ways of doing it, and you can switch from one to the other whenever you like:

- **With forms**, in the **Documentation** tab: **Edit information** changes the general details and the servers,
  **Operation** adds one, and when you open any of them, its **Edit** tab changes the parameters, the body and the responses. The
  schemas have a pencil next to them. It respects the file's comments and order.
- **In the file**, in the **YAML** (or **JSON**) tab, with line numbers and, next to it, the **warnings** (updated as you type; press one to go to its
  line) or the **preview** of the documentation.

It checks what goes wrong most: the version, `info.title` and `info.version`, that there are paths and they start with `/`, that each
operation has responses, that the `{id}` path parameters are declared (and the other way round), repeated
`operationId`s and **`$ref`s that lead nowhere**.

`Ctrl+S` saves. A file that can't be read (broken YAML or JSON) **isn't saved**, so as not to lose the good version, and
if the file changed outside while you were editing it (the AI, another editor) it warns you instead of overwriting it.

## From the terminal

```bash
neco api               # the project's specifications
neco api check         # validates them all; exits with an error if there are errors (for CI or a git hook)
neco api check workspace/api/openapi.yaml
neco api new docs/payments.openapi.yaml "Payments"
neco api rename docs/payments.openapi.yaml "Charges"
neco api copy docs/payments.openapi.yaml docs/payments-v2.openapi.json "Payments v2"
neco api remove docs/payments-v2.openapi.json --yes
```

:::tip For the AI
Ask your assistant to keep the specification up to date when the API changes (“add the endpoint to
`workspace/api/openapi.yaml`”) and to run `neco api check` before finishing.
:::
