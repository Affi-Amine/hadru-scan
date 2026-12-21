# ADR 0001: Standalone open-source release of the scanner

- Status: accepted
- Date: 2026-12-21

## Context
The scanner was built inside Hadru's private monorepo, next to an evaluation engine and other tools. We want the scanner to be usable, auditable and improvable by anyone, without depending on any closed code.

## Decision
Release the scanner, its report schema and its scorecard renderer as one standalone package, `hadru-scan`, under Apache-2.0. The CLI is offline-only: the `--exec` mode, which needs a Docker sandbox from the private codebase, is not included.

## Consequences
- The package depends only on `zod`, `yaml` and `commander`.
- Changes to the checks happen here first. Hadru's private tools consume this package.
