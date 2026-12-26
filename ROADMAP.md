# Roadmap

hadru-scan stays open source (Apache-2.0), offline and deterministic: no generative AI inside any check.

## Now: 0.1.x

Released on npm as `hadru-scan@0.1.0`. 41 checks across agent context files, agent guardrails, verification, and AI use and governance. Each finding comes with its evidence and a confidence level.

Ongoing work:

- Fix false positives as people report them. Every fix gets a regression test built from the real case.
- A better interactive report.

## Planned, seeking funding: a dependency gate for AI agents

Coding agents now add dependencies on their own. A package name an agent invents can be registered by an attacker ("slopsquatting"), a lookalike name can carry malware, and a real package can have known vulnerabilities or an incompatible license. The planned module checks every dependency, whether a human or an agent adds it:

1. **Exact versions from lockfiles.** Today the scanner detects lockfiles for 9 ecosystems but does not read the pinned versions inside them. It would read them, starting with npm and PyPI.
2. **purl for every dependency.** Express each package as a [Package URL](https://github.com/package-url/purl-spec), the standard identifier that works across registries.
3. **Open package metadata.** Look each purl up in open data, such as AboutCode's PurlDB, VulnerableCode and ScanCode license data: does the package exist, how old is it, where does it come from, what license does it have, does it have known vulnerabilities, and is its name close to a popular package's. An offline cache keeps scans fast and repeatable.
4. **Policy decisions.** A policy file in the repo turns those facts into allow, deny or review. The output is machine-readable JSON plus SPDX and CycloneDX.
5. **Hooks for agents and CI.** Run the gate when an agent (Claude Code, GitHub Copilot, Cursor) or a human adds a dependency, and as a CI step.
6. **Giving back.** Report metadata errors found along the way to the upstream open databases.

This module does not exist yet. If you maintain a tool or database in this space and want to compare notes, open an issue.

## Later

- Other currencies in the cost section.
- Reading agent settings on developer machines (`~/.claude`, `~/.codex`, managed settings), as aggregates only.
