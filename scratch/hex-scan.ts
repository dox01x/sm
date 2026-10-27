import fs from "fs";
import path from "path";

const SRC_DIR = path.resolve("./src");

interface HexMatch {
  file: string;
  line: number;
  hex: string;
  context: string;
}

const hexMatches: HexMatch[] = [];

// Allowlist files that define the design tokens or print builder templates
const allowlistPatterns = [
  /tokens\.css/,
  /print-docs\.css/,
  /print-document-builder\.ts/,
  /finance-receipt-template\.ts/,
  /results-report-template\.ts/,
  /tailwind/,
  /globals\.css/,
];

function scanFile(filePath: string) {
  const relPath = path.relative(process.cwd(), filePath).replace(/\\/g, "/");
  if (allowlistPatterns.some((pattern) => pattern.test(relPath))) return;

  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");

  lines.forEach((line, idx) => {
    // Look for #[0-9a-fA-F]{3,8} outside comments or chart configurations
    const matches = line.match(/#[0-9a-fA-F]{3,8}\b/g);
    if (matches) {
      matches.forEach((hex) => {
        // Exclude chart palettes if standard, or flag them
        hexMatches.push({
          file: relPath,
          line: idx + 1,
          hex,
          context: line.trim(),
        });
      });
    }
  });
}

function walkDir(dir: string) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".next") {
        walkDir(fullPath);
      }
    } else if (/\.(tsx|ts|css)$/.test(entry.name)) {
      scanFile(fullPath);
    }
  }
}

walkDir(SRC_DIR);

console.log(`Total raw hex occurrences found: ${hexMatches.length}`);
const fileCounts: Record<string, number> = {};
hexMatches.forEach((m) => {
  fileCounts[m.file] = (fileCounts[m.file] || 0) + 1;
});
console.log("\nCounts by file:");
for (const [file, count] of Object.entries(fileCounts)) {
  console.log(`  ${file}: ${count}`);
}
console.log("\nSample matches:");
console.log(JSON.stringify(hexMatches.slice(0, 15), null, 2));
