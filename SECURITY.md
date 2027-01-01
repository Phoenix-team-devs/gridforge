# Security policy

## Reporting a vulnerability

Please report security problems privately by email to **support@gridforge.dev**. Do not open a
public issue or pull request for a vulnerability.

Include:

- the package and version (for example `@gridforge/react` 0.10.0)
- what you found and the impact you expect
- steps or a small example that reproduces it

We will reply to tell you we have it, and tell you what we plan to do once we have looked into it.
We will credit you in the release notes if you wish.

## Supported versions

Security fixes are made in the latest version line of `@gridforge/react` and
`@gridforge/react-pro`, and they ship as a patch release of that line (for example `0.9.4` for the
`0.9` line). Every patch release of a version line is part of that line: a line stays supported as a
whole, and we do not withdraw patches from it. This section says where fixes are published; it does
not change what a `@gridforge/react-pro` licence covers: a version line first released after the
licence's `updatesUntil` date is outside it.

New features are never added in a patch release, so updating to the newest patch of your line only
brings fixes.

## What is in scope

The packages whose source is in this repository: `@gridforge/react`, `@gridforge/react-pro`, and the
packages they are built from.
Problems in your own application, in third-party libraries we depend on (report those upstream), or
in the gridforge.dev website are not covered here.
