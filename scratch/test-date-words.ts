import { dateInWords } from "../src/lib/print-document-builder";

const dates = [
  "2024-02-29", // Leap year
  "2024-01-01", // 1st
  "2024-12-31", // 31st
  "2000-02-29", // Leap year century
  "2023-08-15",
];

dates.forEach((d) => {
  console.log(`${d} -> "${dateInWords(d)}"`);
});
