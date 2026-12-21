import {
  normalizeClassKey,
  matchesClassName,
  isBoardEvaluationClass,
  sortClassesByGrade,
  filterDisplayClasses,
  deduplicateGradingRules,
  compareStudentRoll,
} from "../../src/lib/class-normalization";

console.log("==============================================================================");
console.log("🧪 CLASS NORMALIZATION, DEDUPLICATION & ROLL ORDERING UNIT TEST SUITE");
console.log("==============================================================================\n");

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✔ [PASS] ${message}`);
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

console.log("▶ 1. normalizeClassKey & matchesClassName");
{
  assert(normalizeClassKey("Six") === "6", 'Normalizes "Six" -> "6"');
  assert(normalizeClassKey("Class 6") === "6", 'Normalizes "Class 6" -> "6"');
  assert(normalizeClassKey("class six") === "6", 'Normalizes "class six" -> "6"');
  assert(normalizeClassKey("Grade 10") === "10", 'Normalizes "Grade 10" -> "10"');
  assert(normalizeClassKey("Arbitrary Label", 6) === "6", "Prefers explicit numericValue when provided");
  assert(normalizeClassKey("Examinee") === "99", 'Normalizes "Examinee" -> "99"');

  assert(matchesClassName("Six", "Class 6"), 'Matches "Six" with "Class 6"');
  assert(matchesClassName("Nine", "class 9"), 'Matches "Nine" with "class 9"');
  assert(matchesClassName("Ten", "10"), 'Matches "Ten" with "10"');
  assert(!matchesClassName("Six", "Seven"), 'Does not match "Six" with "Seven"');
  assert(!matchesClassName("Nursery", "KG"), 'Does not collide "Nursery" with "KG"');
  assert(!matchesClassName("", "Six"), "Does not match empty string");
}

console.log("\n▶ 2. isBoardEvaluationClass");
{
  const configured = ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10", "Ten"];
  assert(isBoardEvaluationClass("Six", configured, 6), 'Treats "Six" as board-evaluated when config lists "Class 6"');
  assert(isBoardEvaluationClass("Nine", configured, 9), 'Treats "Nine" as board-evaluated when config lists "Class 9"');
  assert(isBoardEvaluationClass("Ten", configured, 10), 'Treats "Ten" as board-evaluated');
  assert(!isBoardEvaluationClass("Five", configured, 5), 'Does not treat "Five" as board-evaluated');
}

console.log("\n▶ 3. filterDisplayClasses & sortClassesByGrade (Dummy Seed Suppression)");
{
  const rawClasses = [
    { id: "real-ten", name: "Ten", numeric_value: 10 },
    { id: "dummy-6", name: "Class 6", numeric_value: 6 },
    { id: "real-six", name: "Six", numeric_value: 6 },
    { id: "real-five", name: "Five", numeric_value: 5 },
    { id: "dummy-9", name: "Class 9", numeric_value: 9 },
    { id: "real-nine", name: "Nine", numeric_value: 9 },
    { id: "empty-seven", name: "Seven", numeric_value: 7 },
  ];

  const counts = new Map<string, number>([
    ["real-five", 29],
    ["real-six", 22],
    ["dummy-6", 0],
    ["empty-seven", 0],
    ["real-nine", 15],
    ["dummy-9", 0],
    ["real-ten", 35],
  ]);

  const displayed = filterDisplayClasses(rawClasses, counts);
  const ids = displayed.map((c) => c.id);

  assert(!ids.includes("dummy-6"), "Suppresses empty duplicate dummy Class 6 when real Six has 22 students");
  assert(!ids.includes("dummy-9"), "Suppresses empty duplicate dummy Class 9 when real Nine has 15 students");
  assert(ids.includes("real-six"), "Preserves populated real Six class");
  assert(ids.includes("empty-seven"), "Preserves unique empty class Seven when no populated duplicate exists");
  assert(
    ids.join(",") === "real-five,real-six,empty-seven,real-nine,real-ten",
    "Sorts displayed classes in ascending grade order (Five, Six, Seven, Nine, Ten)"
  );

  const sortedOnly = sortClassesByGrade([
    { name: "Ten", numeric_value: 10 },
    { name: "Five", numeric_value: 5 },
    { name: "Six", numeric_value: 6 },
  ]);
  assert(
    sortedOnly.map((c) => c.name).join(",") === "Five,Six,Ten",
    "sortClassesByGrade orders classes by numeric_value ASC"
  );
}

console.log("\n▶ 4. deduplicateGradingRules (56 -> 28 Duplicate Guard)");
{
  const categories = ["100", "50", "25", "10"];
  const grades = ["A+", "A", "A-", "B", "C", "D", "F"];
  const duplicated: Array<{ id: string; marks_category: string; grade: string; min_marks: number }> = [];

  for (let pass = 0; pass < 2; pass++) {
    for (const cat of categories) {
      grades.forEach((grade, idx) => {
        duplicated.push({
          id: `${pass}-${cat}-${grade}`,
          marks_category: cat,
          grade,
          min_marks: 80 - idx * 10,
        });
      });
    }
  }

  assert(duplicated.length === 56, "Constructed 56 duplicated grading rows");
  const deduped = deduplicateGradingRules(duplicated);
  assert(deduped.length === 28, "Deduplicates 56 rows cleanly down to 28 unique (marks_category, grade) entries");
  assert(deduped[0].id === "0-100-A+", "Keeps the earliest row for each duplicate tier");
}

console.log("\n▶ 5. compareStudentRoll (Numeric Pagination Ordering)");
{
  const rolls = ["10", "2", "1", "22", "3", "11"];
  const sorted = [...rolls].sort(compareStudentRoll);
  assert(
    sorted.join(",") === "1,2,3,10,11,22",
    "Sorts student rolls numerically (1, 2, 3, 10, 11, 22 instead of lexicographic 1, 10, 11, 2)"
  );
}

console.log("\n✔ ALL CLASS NORMALIZATION TESTS PASSED!\n");
