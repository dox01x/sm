import fs from "fs";
import path from "path";
import zlib from "zlib";

const filePath = path.resolve("./scratch/test-docs/11-result-card.pdf");
const buf = fs.readFileSync(filePath);
const str = buf.toString("latin1");

// Look for Font objects
const fontMatches = str.match(/\/Font<<[^>]+>>/g);
console.log("Font objects:", fontMatches);

// Find names after /FontName or /BaseFont (may be inside streams or uncompressed)
const matches = str.match(/\/[A-Za-z0-9+]+SourceSans[A-Za-z0-9_-]*/gi);
console.log("SourceSans references in PDF:", matches);

// Let's also check all /BaseFont or font descriptors in uncompressed parts
const allBaseFonts = str.match(/\/BaseFont\s*\/([^\s/>]+)/g);
console.log("allBaseFonts:", allBaseFonts);
