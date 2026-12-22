# Security policy

hadru-scan reads untrusted repositories, so we treat these as security bugs:

- a scanned repo that can make hadru-scan run a command, write outside the results folder, or make a network call
- a secret value appearing in any output (terminal, Markdown, HTML, PDF or `scan.json`)

## Report a vulnerability

Please report privately through [GitHub security advisories](https://github.com/Affi-Amine/hadru-scan/security/advisories/new), not in a public issue. Include steps to reproduce and, if you can, a minimal repo.

We aim to reply within 7 days and to ship a fix for confirmed issues as fast as we can. We'll credit you in the release notes unless you'd rather we didn't.

## Supported versions

Only the latest release gets security fixes.
