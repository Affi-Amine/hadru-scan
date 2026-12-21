import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "yaml";
import type { z } from "zod";
import { ScanAnswers } from "./scan.js";

export class ConfigError extends Error {
  override name = "ConfigError";
}

function formatIssues(file: string, error: z.ZodError): string {
  const lines = error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
  return `Invalid ${file}:\n${lines.join("\n")}`;
}

async function readYaml(file: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    throw new ConfigError(`Cannot read ${file}: ${(err as Error).message}`);
  }
  try {
    return parse(text);
  } catch (err) {
    throw new ConfigError(`Invalid YAML in ${file}: ${(err as Error).message}`);
  }
}

/** Loads and validates a `hadru-scan --answers` file. An empty file means no answer. */
export async function loadScanAnswers(file: string): Promise<ScanAnswers> {
  const path = resolve(file);
  const parsed = ScanAnswers.safeParse((await readYaml(path)) ?? {});
  if (!parsed.success) throw new ConfigError(formatIssues(file, parsed.error));
  return parsed.data;
}
