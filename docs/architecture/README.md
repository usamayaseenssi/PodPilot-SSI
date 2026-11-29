# Architecture diagrams

The interactive diagrams on `/architecture` are standalone pages in `public/architecture/`, built
with [Archify](https://github.com/tt-a1i/archify) from the JSON specs in this folder. Every box cites
the source lines it describes, pinned to a commit, so the links open the exact code on GitHub.

| Page | Spec | Type |
|---|---|---|
| `system.html` | `architecture-podpilot-system.json` | architecture |
| `brief-graph.html` | `architecture-podpilot-brief-graph.json` | architecture |
| `meeting-jira.html` | `workflow-podpilot-meeting-jira.json` | workflow |
| `lending.html` | `sequence-podpilot-lending.json` | sequence |

To rebuild one after changing the code it describes, update its spec (and `meta.repository.revision`
to the new commit), then run from the repository root:

```bash
node <archify>/bin/archify.mjs finalize <type> docs/architecture/<spec>.json <out>.html --repo-root . --quality showcase
```

and copy the result over the matching file in `public/architecture/`. `finalize` checks the schema,
that every cited line exists at the pinned commit, and renders the page in a real browser.
