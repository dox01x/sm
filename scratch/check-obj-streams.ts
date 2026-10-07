import fs from "fs";
import path from "path";
import zlib from "zlib";

const filePath = path.resolve("./scratch/test-docs/11-result-card.pdf");
const buf = fs.readFileSync(filePath);

let pos = 0;
while (pos < buf.length) {
  const streamIdx = buf.indexOf("stream\r\n", pos) !== -1 ? buf.indexOf("stream\r\n", pos) + 8 : buf.indexOf("stream\n", pos) !== -1 ? buf.indexOf("stream\n", pos) + 7 : -1;
  if (streamIdx === -1) break;
  const endStreamIdx = buf.indexOf("endstream", streamIdx);
  if (endStreamIdx === -1) break;

  const streamBuf = buf.subarray(streamIdx, endStreamIdx);
  try {
    const decompressed = zlib.inflateSync(streamBuf).toString("latin1");
    const fontNames = decompressed.match(/\/(?:BaseFont|FontName)\s*\/([^\s/>]+)/g);
    if (fontNames) {
      console.log("Found fonts in stream:", fontNames);
    }
    const anyFontRef = decompressed.match(/SourceSans[A-Za-z0-9_-]*/gi);
    if (anyFontRef) {
      console.log("Found SourceSans in stream:", anyFontRef);
    }
    const fontFamilyRef = decompressed.match(/\/FontFamily\s*\(([^)]+)\)/g);
    if (fontFamilyRef) {
      console.log("Found FontFamily in stream:", fontFamilyRef);
    }
  } catch (e) {
    // not zlib compressed or raw stream
  }
  pos = endStreamIdx + 9;
}
