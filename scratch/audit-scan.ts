import fs from "fs";
import path from "path";

const SRC_DIR = path.resolve("./src");

interface ScanResults {
  prohibitedGradients: { file: string; line: number; match: string }[];
  prohibitedBlurs: { file: string; line: number; match: string }[];
  prohibitedTextShadows: { file: string; line: number; match: string }[];
  prohibitedBoxShadows: { file: string; line: number; match: string }[];
  emojisFound: { file: string; line: number; match: string }[];
  customBreakpoints: { file: string; line: number; match: string }[];
  importantAbuse: { file: string; line: number; match: string }[];
  rawHexInComponentStyles: { file: string; line: number; match: string }[];
  cardLeftBorders: { file: string; line: number; match: string }[];
  nonStandardRadii: { file: string; line: number; match: string }[];
}

const results: ScanResults = {
  prohibitedGradients: [],
  prohibitedBlurs: [],
  prohibitedTextShadows: [],
  prohibitedBoxShadows: [],
  emojisFound: [],
  customBreakpoints: [],
  importantAbuse: [],
  rawHexInComponentStyles: [],
  cardLeftBorders: [],
  nonStandardRadii: [],
};

const emojiRegex = /(\p{Extended_Pictographic})/gu;

function scanFile(filePath: string) {
  const relPath = path.relative(process.cwd(), filePath).replace(/\\/g, "/");
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");

  const isCss = filePath.endsWith(".css");
  const isPrintBuilder = relPath.includes("print-document-builder.ts") || relPath.includes("print-docs.css") || relPath.includes("finance-receipt-template.ts") || relPath.includes("results-report-template.ts");
  const isTokens = relPath.includes("tokens.css");

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;

    // 1. Gradients
    if (/linear-gradient|radial-gradient|conic-gradient|bg-gradient/i.test(line)) {
      results.prohibitedGradients.push({ file: relPath, line: lineNum, match: line.trim() });
    }

    // 2. Blur / Backdrop filter
    if (/backdrop-blur|backdrop-filter|blur\(/i.test(line)) {
      results.prohibitedBlurs.push({ file: relPath, line: lineNum, match: line.trim() });
    }

    // 3. Text Shadow
    if (/text-shadow/i.test(line)) {
      results.prohibitedTextShadows.push({ file: relPath, line: lineNum, match: line.trim() });
    }

    // 4. Box shadow (excluding shadow-menu, shadow-modal, or tokens/print-docs base)
    if (!isTokens && (/(shadow-md|shadow-lg|shadow-xl|shadow-2xl|box-shadow)/i.test(line))) {
      // Allow Dialog/Dropdown/Popover and token references
      const isAllowedModalOrMenu = /modal|dialog|dropdown|popover|sheet|menu|--shadow/i.test(line) || /DialogContent|DropdownMenuContent|PopoverContent|SheetContent/.test(content);
      if (!isAllowedModalOrMenu) {
        results.prohibitedBoxShadows.push({ file: relPath, line: lineNum, match: line.trim() });
      }
    }

    // 5. Emojis
    const emojiMatches = line.match(emojiRegex);
    if (emojiMatches) {
      // Exclude comment blocks if needed, but flag all in UI
      results.emojisFound.push({ file: relPath, line: lineNum, match: emojiMatches.join(" ") });
    }

    // 6. Custom Breakpoints
    const bpMatch = line.match(/@media[^{]*\((?:max|min)-width:\s*(\d+)px\)/i);
    if (bpMatch) {
      const px = parseInt(bpMatch[1], 10);
      if (px !== 768 && px !== 1024) {
        results.customBreakpoints.push({ file: relPath, line: lineNum, match: line.trim() });
      }
    }

    // 7. Tailwind custom media query or breakpoint
    if (/(max-w-\[|min-w-\[|w-\[|@media)/.test(line)) {
      const customBp = line.match(/(?:max|min)-\[(\d+)px\]/);
      if (customBp) {
        const px = parseInt(customBp[1], 10);
        if (px !== 768 && px !== 1024) {
          results.customBreakpoints.push({ file: relPath, line: lineNum, match: line.trim() });
        }
      }
    }

    // 8. Card colored left border
    if (/\b(?:border-l-4|border-l-\[|border-l-2)\b/i.test(line) && /card|Card|bg-card/i.test(line)) {
      results.cardLeftBorders.push({ file: relPath, line: lineNum, match: line.trim() });
    }

    // 9. !important in custom CSS (outside globals.css base layer or print CSS)
    if (!relPath.includes("globals.css") && !relPath.includes("print") && /!important/.test(line)) {
      results.importantAbuse.push({ file: relPath, line: lineNum, match: line.trim() });
    }

    // 10. Non-standard rounded (e.g. rounded-[10px], rounded-[14px], rounded-3xl)
    const customRounded = line.match(/rounded-\[(\d+)px\]/);
    if (customRounded) {
      const r = parseInt(customRounded[1], 10);
      if (![0, 4, 6, 8, 12, 9999].includes(r)) {
        results.nonStandardRadii.push({ file: relPath, line: lineNum, match: line.trim() });
      }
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

console.log("\n=== AUDIT SCAN SUMMARY ===");
console.log(`Prohibited Gradients: ${results.prohibitedGradients.length}`);
results.prohibitedGradients.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Prohibited Blurs: ${results.prohibitedBlurs.length}`);
results.prohibitedBlurs.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Prohibited Text Shadows: ${results.prohibitedTextShadows.length}`);
results.prohibitedTextShadows.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Prohibited Box Shadows: ${results.prohibitedBoxShadows.length}`);
results.prohibitedBoxShadows.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Emojis Found: ${results.emojisFound.length}`);
results.emojisFound.slice(0, 10).forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Custom Breakpoints (non 768/1024): ${results.customBreakpoints.length}`);
results.customBreakpoints.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Card Left Accent Borders: ${results.cardLeftBorders.length}`);
results.cardLeftBorders.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));

console.log(`Non-Standard Radii: ${results.nonStandardRadii.length}`);
results.nonStandardRadii.forEach(x => console.log(`  ${x.file}:${x.line} -> ${x.match}`));



