# Working on Lesy

Read README.md and the relevant docs before a change. Start with the first unfinished milestone in docs/ROADMAP.md unless the task names a different one.

- Keep PRs small enough to explain one user-visible change. State the problem, trade-offs, checks run and untested behavior.
- Use React and TypeScript. Keep EPUB rendering behind an adapter so UI logic does not depend on a particular library.
- Use original or redistributable test text. Keep personal books, environment files, credentials and passage logs out of git.
- Keep provider calls server-side. The first milestone must run without a key or network service.
- Preserve the single-tap rule and the reading position. Include regression tests for gestures and passage boundaries when changing the reader.
- Record actual build, type-check and test commands in README.md when scaffolding. Report simulated browser and physical iPhone results separately.

For every task, read the [post-build checklist](docs/AGENT-POST-BUILD.md) before making changes and complete the applicable checks before reporting back.
