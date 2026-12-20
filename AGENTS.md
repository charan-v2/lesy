# Working on Lesy

Read README.md and the relevant docs before a change. Start with the first unfinished milestone in docs/ROADMAP.md unless the task names a different one.

- Keep PRs small enough to explain one user-visible change. State the problem, trade-offs, checks run and untested behavior.
- Use React and TypeScript. Keep EPUB rendering behind an adapter so UI logic does not depend on a particular library.
- Use original or redistributable test text. Keep personal books, environment files, credentials and passage logs out of git.
- Keep actual build, type-check and test commands in README.md.
- Keep provider calls server-side. The first milestone must run without a key or network service.

Every task must follow the [release gate](docs/AGENT-POST-BUILD.md) from specification through handoff. Before changing behavior, read the [interaction contract](docs/DESIGN.md) and update the affected outcomes first. Use their IDs in regression tests.
