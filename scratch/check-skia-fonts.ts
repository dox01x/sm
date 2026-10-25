import fs from "fs";
import path from "path";
import zlib from "zlib";

const b = fs.readFileSync(path.resolve("./scratch/test-docs/11-result-card.pdf"));
const s = b.toString("latin1");

const streamMatches: number[] = [];
let idx = 0;
while ((idx = s.indexOf("stream", idx)) !== -1) {
  // Find byte after newline
  let start = idx + 6;
  if (s[start] === "\r") start++;
  if (s[start] === "\n") start++;
  const end = s.indexOf("endstream", start);
  if (end !== -1) {
    const raw = b.subarray(start, end);
    try {
      const dec = zlib.inflateSync(raw).toString("latin1");
      const fonts = dec.match(/\/(?:BaseFont|FontName|FamilyName)\s*\/([^\s/>]+)/g);
      if (fonts) console.log("Stream fonts:", fonts);
      const ttMatches = dec.match(/[A-Z]{6}\+([A-Za-z0-9_-]+)/g);
      if (ttMatches) console.log("Embedded Subsets:", ttMatches);
    } catch {}
  }
  idx += 6;
}
