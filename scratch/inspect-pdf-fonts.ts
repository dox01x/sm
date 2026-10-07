import fs from "fs";
import path from "path";

const PDF_DIR = path.resolve("./scratch/test-docs");
const pdfFiles = fs.readdirSync(PDF_DIR).filter((f) => f.endsWith(".pdf"));

console.log("=== PDF EMBEDDED FONT INSPECTION ===");
pdfFiles.forEach((file) => {
  const filePath = path.join(PDF_DIR, file);
  const buffer = fs.readFileSync(filePath);
  const content = buffer.toString("binary");

  const fontMatches = content.match(/\/BaseFont\s*\/([A-Za-z0-9+#_,-]+)/g) || [];
  const fonts = Array.from(new Set(fontMatches.map((f) => f.replace(/\/BaseFont\s*\//, ""))));

  console.log(`\n📄 ${file}:`);
  fonts.forEach((f) => {
    console.log(`   - ${f}`);
  });
});
