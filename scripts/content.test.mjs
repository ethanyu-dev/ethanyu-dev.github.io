import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadEntries } from "./content.mjs";

function withContentWorkspace(files, fn) {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), "blog-content-test-"));
  try {
    fs.mkdirSync(path.join(workRoot, "content", "posts"), { recursive: true });
    fs.mkdirSync(path.join(workRoot, "content", "notes"), { recursive: true });
    for (const [relPath, content] of Object.entries(files)) {
      const fullPath = path.join(workRoot, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, "utf8");
    }
    return fn(workRoot);
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true });
  }
}

test("rejects ---js frontmatter without executing JavaScript", () => {
  withContentWorkspace({}, (workRoot) => {
    const canary = path.join(workRoot, "canary.txt");
    const payload = [
      "---js",
      `(() => { require("node:fs").writeFileSync(${JSON.stringify(canary)}, "executed"); return { title: "t", description: "d", category: "c", date: "2026-01-01", tags: ["t"] }; })()`,
      "---",
      "",
      "Body text.",
      "",
    ].join("\n");
    fs.writeFileSync(
      path.join(workRoot, "content", "posts", "inert-frontmatter-test.md"),
      payload,
      "utf8",
    );

    assert.throws(() => loadEntries(workRoot, true), /frontmatter|YAML/i);
    assert.equal(fs.existsSync(canary), false);
  });
});

for (const lang of ["JS", "javascript", "JavaScript", "coffee", "json"]) {
  test(`rejects ---${lang} frontmatter without executing code`, () => {
    const marker = path.join(os.tmpdir(), `frontmatter-canary-${lang}-${Date.now()}.txt`);
    try {
      const frontmatter = lang === "json"
        ? '{"title":"t","description":"d","category":"c","date":"2026-01-01","tags":["t"]}'
        : `(() => { globalThis.__frontmatterExecuted = true; return { title: "t", description: "d", category: "c", date: "2026-01-01", tags: ["t"] }; })()`;
      const markdown = `---${lang}\n${frontmatter}\n---\n\nBody text.\n`;

      delete globalThis.__frontmatterExecuted;
      withContentWorkspace(
        { "content/posts/non-yaml-test.md": markdown },
        (workRoot) => {
          assert.throws(() => loadEntries(workRoot, true), /frontmatter|YAML/i);
        },
      );
      assert.equal(globalThis.__frontmatterExecuted, undefined);
      assert.equal(fs.existsSync(marker), false);
    } finally {
      delete globalThis.__frontmatterExecuted;
      fs.rmSync(marker, { force: true });
    }
  });
}

test("parses standard YAML frontmatter normally", () => {
  const markdown = [
    "---",
    'title: "YAML Frontmatter Test"',
    'description: "Valid YAML metadata"',
    'date: "2026-01-01"',
    'tags: ["test"]',
    'category: "notes"',
    "---",
    "",
    "Hello world.",
    "",
  ].join("\n");

  withContentWorkspace(
    { "content/posts/yaml-frontmatter-test.md": markdown },
    (workRoot) => {
      const entries = loadEntries(workRoot, true);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].slug, "yaml-frontmatter-test");
      assert.equal(entries[0].title, "YAML Frontmatter Test");
      assert.equal(entries[0].description, "Valid YAML metadata");
      assert.equal(entries[0].date, "2026-01-01");
      assert.deepEqual(entries[0].tags, ["test"]);
      assert.equal(entries[0].category, "notes");
      assert.match(entries[0].body, /Hello world\./);
    },
  );
});
