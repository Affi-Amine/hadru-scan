/** Writes docs/checks.md from the check definitions. Usage: pnpm docs:checks */
import { writeFileSync } from "node:fs";
import { renderChecksDoc } from "../src/scan/checks-doc.js";

writeFileSync(new URL("../docs/checks.md", import.meta.url), renderChecksDoc());
