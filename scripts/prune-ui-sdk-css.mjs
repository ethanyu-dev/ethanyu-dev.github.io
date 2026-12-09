import fs from "node:fs";
import path from "node:path";

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts"]);
const UI_SDK_IMPORT_RE = /(?:from\s+|import\s*\(\s*)["']@ui-sdk\/react\/([a-z0-9-]+)(?:\/[^"']*)?["']/g;
const DATA_SLOT_EXACT_RE = /\[data-slot=["']([^"']+)["']\]/g;
const FUNCTIONAL_PSEUDO_RE = /^:(is|where|not|has)\(/;

/**
 * Recursively scan `srcDir` for `@ui-sdk/react/<component>` imports.
 * @param {string} srcDir
 * @returns {Set<string>}
 */
export function findUsedUiSdkComponents(srcDir) {
  const used = new Set();

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
        const content = fs.readFileSync(fullPath, "utf8");
        UI_SDK_IMPORT_RE.lastIndex = 0;
        let match;
        while ((match = UI_SDK_IMPORT_RE.exec(content)) !== null) {
          used.add(match[1]);
        }
      }
    }
  }

  walk(srcDir);
  return used;
}

/**
 * Check if a `data-slot` value (or `ui-*` custom element suffix) belongs to any used component.
 * @param {string} slotName
 * @param {Set<string>} usedComponents
 */
export function isSlotUsed(slotName, usedComponents) {
  for (const comp of usedComponents) {
    if (slotName === comp || slotName.startsWith(`${comp}-`)) {
      return true;
    }
  }
  return false;
}

/**
 * Split a CSS selector list by top-level commas, respecting (), [], and quotes.
 * @param {string} input
 * @returns {string[]}
 */
function splitSelectorList(input) {
  const parts = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === "\\") {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth++;
    } else if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === "[") {
      bracketDepth++;
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Find the matching closing parenthesis index for an opening `(` at `openIndex`.
 * @param {string} input
 * @param {number} openIndex
 */
function findMatchingParen(input, openIndex) {
  let depth = 0;
  let bracketDepth = 0;
  let quote = null;

  for (let i = openIndex; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === "\\") {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "[") {
      bracketDepth++;
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (bracketDepth === 0) {
      if (ch === "(") {
        depth++;
      } else if (ch === ")") {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

/**
 * Check whether a plain selector segment (outside functional pseudo-classes)
 * requires any unused `[data-slot="..."]` or `ui-*` custom element.
 * @param {string} segment
 * @param {Set<string>} usedComponents
 */
function segmentRequiresUnusedComponent(segment, usedComponents) {
  DATA_SLOT_EXACT_RE.lastIndex = 0;
  let match;
  while ((match = DATA_SLOT_EXACT_RE.exec(segment)) !== null) {
    if (!isSlotUsed(match[1], usedComponents)) {
      return true;
    }
  }

  // Strip attribute selectors [...] and quoted strings before checking `ui-*` custom element tags.
  const withoutAttrs = segment.replace(/\[[^\]]*\]/g, " ");
  const uiTagRe = /(?:^|[\s>+~(,])ui-([a-z0-9-]+)(?=$|[\s>+~),:.[#])/g;
  while ((match = uiTagRe.exec(withoutAttrs)) !== null) {
    if (!isSlotUsed(match[1], usedComponents)) {
      return true;
    }
  }

  return false;
}

/**
 * Prune a single complex selector (no top-level commas).
 * Returns the pruned selector string, or `null` if it can never match any used component.
 * @param {string} complexSelector
 * @param {Set<string>} usedComponents
 * @returns {string | null}
 */
function pruneComplexSelector(complexSelector, usedComponents) {
  let result = "";
  let plainBuffer = "";
  let i = 0;
  let bracketDepth = 0;
  let quote = null;

  while (i < complexSelector.length) {
    const ch = complexSelector[i];

    if (quote) {
      plainBuffer += ch;
      if (ch === "\\" && i + 1 < complexSelector.length) {
        i++;
        plainBuffer += complexSelector[i];
      } else if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      plainBuffer += ch;
      i++;
      continue;
    }

    if (ch === "[") {
      bracketDepth++;
      plainBuffer += ch;
      i++;
      continue;
    }

    if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      plainBuffer += ch;
      i++;
      continue;
    }

    if (bracketDepth === 0 && ch === ":") {
      const slice = complexSelector.slice(i);
      const pseudoMatch = slice.match(FUNCTIONAL_PSEUDO_RE);
      if (pseudoMatch) {
        const pseudoName = pseudoMatch[1];
        const openIdx = i + pseudoName.length + 1;
        const closeIdx = findMatchingParen(complexSelector, openIdx);
        if (closeIdx !== -1) {
          if (segmentRequiresUnusedComponent(plainBuffer, usedComponents)) {
            return null;
          }
          result += plainBuffer;
          plainBuffer = "";

          const inner = complexSelector.slice(openIdx + 1, closeIdx);
          const innerParts = splitSelectorList(inner);
          const keptInner = [];
          for (const part of innerParts) {
            const pruned = pruneComplexSelector(part, usedComponents);
            if (pruned !== null) keptInner.push(pruned);
          }

          if (pseudoName === "not") {
            // If all excluded selectors are unused, `:not(...)` is vacuously true and can be omitted.
            if (keptInner.length > 0) {
              result += `:not(${keptInner.join(", ")})`;
            }
          } else {
            // For `:is(...)`, `:where(...)`, `:has(...)`, if no branches survive, the selector is dead.
            if (keptInner.length === 0) {
              return null;
            }
            result += `:${pseudoName}(${keptInner.join(", ")})`;
          }

          i = closeIdx + 1;
          continue;
        }
      }
    }

    plainBuffer += ch;
    i++;
  }

  if (segmentRequiresUnusedComponent(plainBuffer, usedComponents)) {
    return null;
  }
  result += plainBuffer;

  const trimmed = result.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Prune a selector list (possibly comma-separated).
 * Returns the pruned selector string, or `null` if no branch survives.
 * @param {string} selector
 * @param {Set<string>} usedComponents
 * @returns {string | null}
 */
export function pruneSelector(selector, usedComponents) {
  const parts = splitSelectorList(selector);
  const kept = [];
  for (const part of parts) {
    const pruned = pruneComplexSelector(part, usedComponents);
    if (pruned !== null) kept.push(pruned);
  }
  return kept.length > 0 ? kept.join(", ") : null;
}

/**
 * Recursively prune rules and at-rules inside a PostCSS container (`@layer ui-sdk`).
 * @param {import("postcss").Container} container
 * @param {Set<string>} usedComponents
 */
function pruneContainer(container, usedComponents) {
  for (const node of [...container.nodes]) {
    if (node.type === "rule") {
      const pruned = pruneSelector(node.selector, usedComponents);
      if (pruned === null) {
        node.remove();
        continue;
      }
      node.selector = pruned;
      if (node.nodes && node.nodes.length > 0) {
        pruneContainer(node, usedComponents);
        const hasRemaining = node.nodes.some(
          (child) => child.type === "decl" || child.type === "rule" || child.type === "atrule",
        );
        if (!hasRemaining) {
          node.remove();
        }
      }
    } else if (node.type === "atrule" && node.nodes) {
      pruneContainer(node, usedComponents);
      const hasRemaining = node.nodes.some(
        (child) => child.type === "decl" || child.type === "rule" || child.type === "atrule",
      );
      if (!hasRemaining) {
        node.remove();
      }
    }
  }
}

/**
 * Create a PostCSS plugin that prunes unused `@layer ui-sdk` rules based on `src/` imports.
 * @param {string} root
 */
export function createPruneUiSdkPostcssPlugin(root) {
  const srcDir = path.join(root, "src");
  return {
    postcssPlugin: "prune-ui-sdk-css",
    Once(cssRoot) {
      const uiSdkLayers = cssRoot.nodes.filter(
        (node) => node.type === "atrule" && node.name === "layer" && node.params.trim() === "ui-sdk",
      );
      if (uiSdkLayers.length === 0) return;

      const usedComponents = findUsedUiSdkComponents(srcDir);
      for (const layer of uiSdkLayers) {
        pruneContainer(layer, usedComponents);
      }
    },
  };
}

/**
 * Vite plugin that wires PostCSS pruning of `@ui-sdk/core/dist/web.css` into Vite's CSS pipeline.
 * @param {string} root
 */
export function pruneUiSdkCss(root) {
  return {
    name: "prune-ui-sdk-css",
    config(userConfig) {
      const existing = userConfig.css?.postcss;
      const plugin = createPruneUiSdkPostcssPlugin(root);
      if (existing && typeof existing === "object" && Array.isArray(existing.plugins)) {
        return {
          css: {
            postcss: {
              ...existing,
              plugins: [...existing.plugins, plugin],
            },
          },
        };
      }
      return {
        css: {
          postcss: {
            plugins: [plugin],
          },
        },
      };
    },
  };
}
