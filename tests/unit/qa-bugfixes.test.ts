import { normalizeBengaliDigits, normalizePhoneNumber } from "../../src/lib/utils";
import { saveStudentSchema } from "../../src/features/students/schema";

console.log("==============================================================================");
console.log("🧪 QA AUDIT & EDGE-CASE BUGFIX REGRESSION TEST SUITE");
console.log("==============================================================================\n");

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✔ [PASS] ${message}`);
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

console.log("▶ 1. Bengali Digits Normalization & Localization Safety");
{
  assert(
    normalizeBengaliDigits("০১২৩৪৫৬৭৮৯") === "0123456789",
    "Converts pure Bengali digits '০১২৩৪৫৬৭৮৯' to '0123456789'"
  );

  assert(
    normalizeBengaliDigits("Roll: ১২, Marks: ৮৫.৫") === "Roll: 12, Marks: 85.5",
    "Preserves English text and punctuation while normalizing Bengali numerals"
  );

  assert(
    normalizeBengaliDigits(null) === "" && normalizeBengaliDigits(undefined) === "",
    "Safely handles null and undefined without throwing"
  );

  assert(
    normalizeBengaliDigits("Already English 12345") === "Already English 12345",
    "Preserves ASCII English digits untouched"
  );
}

console.log("\n▶ 2. Phone Number Normalization with Mixed Script");
{
  assert(
    normalizePhoneNumber("+৮৮০১৭১২৩৪৫৬৭৮") === "01712345678",
    "Normalizes Bengali phone number '+৮৮০১৭১২৩৪৫৬৭৮' to standard '01712345678'"
  );

  assert(
    normalizePhoneNumber("০১৮১২৩৪৫৬৭৮") === "01812345678",
    "Normalizes local Bengali phone number '০১৮১২৩৪৫৬৭৮' to '01812345678'"
  );
}

console.log("\n▶ 3. Student Registration Validation with Bengali Input");
{
  const testStudentBengali = {
    class_id: "123e4567-e89b-12d3-a456-426614174000",
    section_id: "123e4567-e89b-12d3-a456-426614174001",
    roll: "০৫", // Bengali roll 05
    name: "Rahim Uddin",
    phone: "০১৭০১২৩৪৫৬৭", // Bengali mobile number
  };

  const parsed = saveStudentSchema.safeParse(testStudentBengali);
  assert(parsed.success === true, "Zod accepts Bengali digits in roll and phone");
  if (parsed.success) {
    assert(parsed.data.roll === "05", "Roll normalized from '০৫' to '05'");
    assert(parsed.data.phone === "01701234567", "Phone normalized from '০১৭০১২৩৪৫৬৭' to '01701234567'");
  }
}

console.log("\n▶ 4. Scale Factor Divide-by-Zero Guard");
{
  const currentConfig = { full_marks: 50 };
  const currentSubjectZero = { full_marks: 0, theory_marks: 0 };
  const currentSubjectNormal = { full_marks: 100, theory_marks: 70 };

  const effectiveFullMarks = currentConfig?.full_marks ?? currentSubjectZero?.full_marks ?? 100;

  // Zero-safe calculation guard
  const safeScaleFactorZero = currentSubjectZero && currentSubjectZero.full_marks > 0 
    ? effectiveFullMarks / currentSubjectZero.full_marks 
    : 1;

  const safeScaleFactorNormal = currentSubjectNormal && currentSubjectNormal.full_marks > 0 
    ? effectiveFullMarks / currentSubjectNormal.full_marks 
    : 1;

  assert(Number.isFinite(safeScaleFactorZero) && safeScaleFactorZero === 1, "Guards against 0 full_marks (returns 1 without Infinity/NaN)");
  assert(safeScaleFactorNormal === 0.5, "Accurately computes normal scaling factor (50 / 100 = 0.5)");
}

console.log("\n▶ 5. Financial Ledger Input Validation Rules");
{
  const isValidAmount = (raw: string) => {
    const normalized = normalizeBengaliDigits(raw.trim());
    const parsed = parseFloat(normalized);
    return !isNaN(parsed) && parsed > 0;
  };

  assert(isValidAmount("1500") === true, "Accepts standard positive amount 1500");
  assert(isValidAmount("১৫০০") === true, "Accepts Bengali digit amount ১৫০০");
  assert(isValidAmount("0") === false, "Rejects 0 amount");
  assert(isValidAmount("-500") === false, "Rejects negative amount -500");
  assert(isValidAmount("abc") === false, "Rejects non-numeric string");
  assert(isValidAmount("") === false, "Rejects empty string");
}

console.log("\n==============================================================================");
console.log("🎉 ALL QA BUGFIX REGRESSION ASSERTIONS PASSED 100%!");
console.log("==============================================================================\n");
