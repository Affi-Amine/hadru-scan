// vitest setupFiles: tests never depend on a gitleaks installed on the machine running them.
import { hideGitleaksFromPath } from "./test-helpers.js";

hideGitleaksFromPath();
