import { amountInWords } from "../src/lib/finance-utils";

const testCases = [0, 1, 10, 11, 100, 101, 1000, 1001, 1500, 25000, 100000, 12345, 99999, 1234567, 1250.50];
testCases.forEach((n) => {
  console.log(`${n} -> "${amountInWords(n)}"`);
});
