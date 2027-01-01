# Contributing to GridForge

Thanks for taking the time. Bug reports, small fixes and clear questions are all welcome.

## How this repository works

This repository is the home of the GridForge Community packages (`packages/core`,
`packages/react-core`, `packages/react`), the Pro package (`packages/react-pro`) and the samples.
Work happens here, in the open.

What this means for you:

- You contribute here, through an issue or a pull request. You do not need anything else.
- A pull request is reviewed here. If it is accepted, it is merged into `main` here.
- Please do not open a pull request that rewrites a large part of the code without an issue first.

## Reporting a bug

Open an issue with the **Bug report** template. The most useful report has:

- the `@gridforge/react` version and the React version
- your browser and operating system
- the smallest code that shows the problem (a CodeSandbox or StackBlitz link is ideal)

For a security problem, do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Suggesting a feature

Open an issue with the **Feature request** template and describe the problem you are trying to
solve, not only the change you have in mind. Not every request fits the grid, and an early
conversation saves you writing code that cannot be merged.

## Sending a pull request

1. Open or find an issue first for anything bigger than a typo or an obvious fix.
2. Fork the repository and create a branch from `main`.
3. Install and check your change:

   ```bash
   npm install
   npm run type-check
   npm test
   npm run build
   ```

4. Add or update a test for the behaviour you changed. A fix without a test is easy to undo later.
5. Keep the pull request to one change, and describe what changed and why.
6. Open the pull request against `main`. The CI checks must pass.

The code is TypeScript. Match the style of the files around your change.

## Releases

Each release is a version of `@gridforge/react`, described in
[packages/react/CHANGELOG.md](packages/react/CHANGELOG.md), which is the single record of what
changed, `@gridforge/react-pro` included. New features arrive in a new minor version, never in a
patch release. Patch releases are for fixes.

## Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Licence

By contributing to `packages/core`, `packages/react-core`, `packages/react` or `samples`, you agree
that your contribution is released under the MIT licence that covers the package it changes.

`@gridforge/react-pro` is not MIT. It is under the commercial licence in
[packages/react-pro/LICENSE](packages/react-pro/LICENSE).
