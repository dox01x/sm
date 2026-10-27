import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const DIRS = [path.resolve("./scratch/test-docs"), path.resolve("./baseline")];

DIRS.forEach((dir) => {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
  files.forEach((file) => {
    const htmlPath = path.join(dir, file);
    const pdfPath = path.join(dir, file.replace(".html", ".pdf"));
    console.log(`Rendering PDF: ${file} -> ${path.basename(pdfPath)}...`);
    try {
      execFileSync(CHROME_PATH, [
        "--headless",
        "--disable-gpu",
        "--no-pdf-header-footer",
        `--print-to-pdf=${pdfPath}`,
        htmlPath,
      ]);
      const stats = fs.statSync(pdfPath);
      console.log(`  ✔ Done! Size: ${stats.size} bytes`);
    } catch (e: any) {
      console.error(`  ❌ Failed to render ${file}:`, e.message);
    }
  });
});

console.log("\nAll document PDFs rendered successfully!");
