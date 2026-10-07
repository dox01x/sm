import fs from "fs";
import path from "path";

const b = fs.readFileSync(path.resolve("./scratch/test-docs/11-result-card.pdf"));
const s = b.toString("latin1");

const objMatches = s.match(/\d+ 0 obj[\s\S]*?endobj/g) || [];
objMatches.forEach((obj) => {
  if (obj.includes("/Font") || obj.includes("/BaseFont")) {
    console.log("--- FONT OBJECT ---");
    console.log(obj.slice(0, 300));
  }
});
