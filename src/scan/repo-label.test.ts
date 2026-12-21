import { describe, expect, it } from "vitest";
import { repoLabel } from "./scan.js";

/** A GitReader stand-in whose only job is to answer `remote.origin.url`. */
const gitWith = (url: string | Error) => ({
  run: async () => {
    if (url instanceof Error) throw url;
    return url;
  },
});

describe("repo label", () => {
  it("uses owner/repo from an https remote, not the directory it was cloned into", async () => {
    expect(
      await repoLabel(gitWith("https://github.com/carthage-software/cel-php.git\n"), "/tmp/scan-Pt2GpEJB"),
    ).toBe("carthage-software/cel-php");
  });

  it("reads ssh remotes and remotes without .git", async () => {
    expect(await repoLabel(gitWith("git@github.com:acme/payments-api.git"), "/tmp/x")).toBe(
      "acme/payments-api",
    );
    expect(await repoLabel(gitWith("ssh://git@gitlab.example.com/team/service"), "/tmp/x")).toBe(
      "team/service",
    );
  });

  it("falls back to the directory name when there is no usable remote", async () => {
    expect(await repoLabel(gitWith(new Error("no such key")), "/work/checkout")).toBe("checkout");
    expect(await repoLabel(gitWith(""), "/work/checkout")).toBe("checkout");
    expect(await repoLabel(gitWith("not-a-url"), "/work/checkout")).toBe("checkout");
  });
});
