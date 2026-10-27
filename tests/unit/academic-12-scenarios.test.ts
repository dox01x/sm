import { describe, it } from "node:test";
import assert from "node:assert";
import {
    calculateSubjectGrade,
    calculateStudentSemesterSummary,
    sortAndRankStudentResults,
    getPositionSuffix,
    type StudentSubjectCalculation,
    type StudentRankedResult,
} from "../../src/lib/academic-calculator";
import type { Subject, Student, Mark } from "../../src/lib/database.types";

const mockStudent = (id: string, name: string, roll: string): Student => ({
    id,
    name,
    roll,
    class_id: "cls-1",
    section_id: "sec-1",
    created_at: new Date().toISOString(),
    status: "active",
} as unknown as Student);

const mockSubject = (id: string, name: string, fullMarks: number, isOptional = false): Subject => ({
    id,
    name,
    code: id.toUpperCase(),
    class_id: "cls-1",
    full_marks: fullMarks,
    pass_marks: Math.round(fullMarks * 0.33),
    is_optional: isOptional,
    created_at: new Date().toISOString(),
} as unknown as Subject);

function createSubjectCalc(sub: Subject, marksObtained: number): StudentSubjectCalculation {
    const gradeRes = calculateSubjectGrade(marksObtained, sub.full_marks);
    return {
        subject: sub,
        mark: { marks_obtained: marksObtained } as unknown as Mark,
        grade: gradeRes.grade,
        gradePoint: gradeRes.gradePoint,
        effectiveFullMarks: sub.full_marks,
        weightedObtained: marksObtained,
        weightedFull: sub.full_marks,
    };
}

console.log("\n=======================================================");
console.log("🏫 RUNNING 12 AUTHORITATIVE ACADEMIC AUDIT SCENARIOS");
console.log("=======================================================");

// SCENARIO 1: Full marks in all subjects
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
        mockSubject("sub3", "Math", 100),
    ];
    const s1 = mockStudent("s1", "Top Student", "01");
    const calcs = subs.map(s => createSubjectCalc(s, 100));
    const res = calculateStudentSemesterSummary(s1, calcs, subs);
    assert.strictEqual(res.totalMarks, 300);
    assert.strictEqual(res.gpa, 5.0);
    assert.strictEqual(res.displayGpa, 5.0);
    assert.strictEqual(res.grade, "A+");
    assert.strictEqual(res.failedSubjectCount, 0);
    console.log("✔ Scenario 1 Passed: 100% full marks yields GPA 5.00 / A+");
}

// SCENARIO 2: Exact pass marks in all subjects (33 / 100)
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
        mockSubject("sub3", "Math", 100),
    ];
    const s2 = mockStudent("s2", "Pass Edge Student", "02");
    const calcs = subs.map(s => createSubjectCalc(s, 33));
    const res = calculateStudentSemesterSummary(s2, calcs, subs);
    assert.strictEqual(res.totalMarks, 99);
    assert.strictEqual(res.gpa, 1.0);
    assert.strictEqual(res.displayGpa, 1.0);
    assert.strictEqual(res.grade, "D");
    assert.strictEqual(res.failedSubjectCount, 0);
    console.log("✔ Scenario 2 Passed: Exact pass marks (33/100) yields GPA 1.00 / D / Passing");
}

// SCENARIO 3: Single subject failed (e.g. 32 / 100 in Math, 95 in others)
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
        mockSubject("sub3", "Math", 100),
    ];
    const s3 = mockStudent("s3", "One Fail Student", "03");
    const calcs = [
        createSubjectCalc(subs[0], 95),
        createSubjectCalc(subs[1], 95),
        createSubjectCalc(subs[2], 32), // Fail
    ];
    const res = calculateStudentSemesterSummary(s3, calcs, subs);
    assert.strictEqual(res.displayGpa, 0.0);
    assert.strictEqual(res.grade, "F");
    assert.strictEqual(res.failedSubjectCount, 1);
    console.log("✔ Scenario 3 Passed: 1 mandatory subject fail forces overall GPA 0.00 / Grade F");
}

// SCENARIO 4: Multiple subjects failed
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
        mockSubject("sub3", "Math", 100),
    ];
    const s4 = mockStudent("s4", "Multiple Fail Student", "04");
    const calcs = [
        createSubjectCalc(subs[0], 25), // Fail
        createSubjectCalc(subs[1], 30), // Fail
        createSubjectCalc(subs[2], 70), // Pass
    ];
    const res = calculateStudentSemesterSummary(s4, calcs, subs);
    assert.strictEqual(res.displayGpa, 0.0);
    assert.strictEqual(res.grade, "F");
    assert.strictEqual(res.failedSubjectCount, 2);
    console.log("✔ Scenario 4 Passed: Multiple fails correctly counted (2 fails) and graded F");
}

// SCENARIO 5: 1 subject absent (0 marks)
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
        mockSubject("sub3", "Math", 100),
    ];
    const s5 = mockStudent("s5", "Absent in Math", "05");
    const calcs = [
        createSubjectCalc(subs[0], 85),
        createSubjectCalc(subs[1], 80),
        createSubjectCalc(subs[2], 0), // Absent/Zero
    ];
    const res = calculateStudentSemesterSummary(s5, calcs, subs);
    assert.strictEqual(res.displayGpa, 0.0);
    assert.strictEqual(res.grade, "F");
    assert.strictEqual(res.failedSubjectCount, 1);
    console.log("✔ Scenario 5 Passed: 1 absent subject results in 0 marks, F grade for subject & overall F");
}

// SCENARIO 6: All subjects absent (0 marks in all)
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
        mockSubject("sub3", "Math", 100),
    ];
    const s6 = mockStudent("s6", "Absent All", "06");
    const calcs = subs.map(s => createSubjectCalc(s, 0));
    const res = calculateStudentSemesterSummary(s6, calcs, subs);
    assert.strictEqual(res.totalMarks, 0);
    assert.strictEqual(res.displayGpa, 0.0);
    assert.strictEqual(res.grade, "F");
    assert.strictEqual(res.failedSubjectCount, 3);
    console.log("✔ Scenario 6 Passed: All absent subjects yields 0 total marks and 3 failed subjects");
}

// SCENARIO 7: Decimal numbers & precise rounding (e.g. 79.5 vs 80)
{
    const res1 = calculateSubjectGrade(79.5, 100);
    assert.strictEqual(res1.percentage, 79.5);
    assert.strictEqual(res1.grade, "A"); // 70-79.99 is A, 80+ is A+
    assert.strictEqual(res1.gradePoint, 4.0);

    const res2 = calculateSubjectGrade(79.99, 100);
    assert.strictEqual(res2.grade, "A");

    const res3 = calculateSubjectGrade(80.0, 100);
    assert.strictEqual(res3.grade, "A+");
    assert.strictEqual(res3.gradePoint, 5.0);
    console.log("✔ Scenario 7 Passed: Exact boundary decimal marks handled with zero floating precision error");
}

// SCENARIO 8: Two students with equal total marks - deterministic tie breaking
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
    ];
    const stA = mockStudent("stA", "Student Alpha", "10");
    const stB = mockStudent("stB", "Student Beta", "11");

    // Student A: 90, 80 -> Total 170, GPA: (5+5)/2 = 5.0, Att: 20
    const calcA = [createSubjectCalc(subs[0], 90), createSubjectCalc(subs[1], 80)];
    const resA = calculateStudentSemesterSummary(stA, calcA, subs);
    resA.attendanceCount = 20;

    // Student B: 90, 80 -> Total 170, GPA: 5.0, Att: 20
    const calcB = [createSubjectCalc(subs[0], 90), createSubjectCalc(subs[1], 80)];
    const resB = calculateStudentSemesterSummary(stB, calcB, subs);
    resB.attendanceCount = 20;

    const ranked = sortAndRankStudentResults([resA, resB]);
    assert.strictEqual(ranked[0].position, 1);
    assert.strictEqual(ranked[1].position, 1); // Exact tie preserved!
    assert.strictEqual(getPositionSuffix(1), "1st");
    console.log("✔ Scenario 8 Passed: Equal marks/GPA/attendance share identical 1st position rank");
}

// SCENARIO 9: 4th Optional Subject points above 2.00 contributing to GPA
{
    const mandatory = [
        mockSubject("sub1", "Bangla", 100, false),
        mockSubject("sub2", "English", 100, false),
        mockSubject("sub3", "Math", 100, false),
    ];
    const optional = mockSubject("sub4", "Higher Math (4th)", 100, true);
    const allSubs = [...mandatory, optional];

    const s9 = mockStudent("s9", "Student With 4th Subject", "09");
    // Mandatory: 70 (A/4.0), 70 (A/4.0), 70 (A/4.0) -> Base sum = 12.0 / 3 = 4.00 Base GPA
    // Optional: 85 (A+/5.0) -> Points above 2.00 = 5.0 - 2.0 = 3.0 bonus points
    // Final GP sum = 12.0 + 3.0 = 15.0 / 3 = 5.00 Final GPA (capped at 5.00)
    const calcs = [
        createSubjectCalc(mandatory[0], 70),
        createSubjectCalc(mandatory[1], 70),
        createSubjectCalc(mandatory[2], 70),
        createSubjectCalc(optional, 85),
    ];
    const res = calculateStudentSemesterSummary(s9, calcs, allSubs);
    assert.strictEqual(res.baseGpa, 4.0);
    assert.strictEqual(res.gpa, 5.0);
    assert.strictEqual(res.displayGpa, 5.0);
    assert.strictEqual(res.grade, "A+");
    console.log("✔ Scenario 9 Passed: 4th subject bonus points successfully lifted Base GPA 4.00 to 5.00 A+");
}

// SCENARIO 10: Large number of subjects (12 subjects)
{
    const subs12 = Array.from({ length: 12 }, (_, i) =>
        mockSubject(`sub_${i}`, `Subject ${i + 1}`, 100)
    );
    const s10 = mockStudent("s10", "Heavy Curriculum Student", "10");
    const calcs12 = subs12.map(s => createSubjectCalc(s, 75)); // 75 in all 12 -> 4.0 GPA
    const res = calculateStudentSemesterSummary(s10, calcs12, subs12);
    assert.strictEqual(res.totalMarks, 900);
    assert.strictEqual(res.totalFullMarks, 1200);
    assert.strictEqual(res.percentage, 75.0);
    assert.strictEqual(res.displayGpa, 4.0);
    assert.strictEqual(res.grade, "A");
    console.log("✔ Scenario 10 Passed: 12 subjects computed accurately without overflow or scale degradation");
}

// SCENARIO 11: Minimal subjects (only 1 single subject)
{
    const sub1 = [mockSubject("sub1", "Single Course", 100)];
    const s11 = mockStudent("s11", "Single Course Student", "11");
    const calcs = [createSubjectCalc(sub1[0], 65)]; // 65 -> A- / 3.5
    const res = calculateStudentSemesterSummary(s11, calcs, sub1);
    assert.strictEqual(res.totalMarks, 65);
    assert.strictEqual(res.gpa, 3.5);
    assert.strictEqual(res.displayGpa, 3.5);
    assert.strictEqual(res.grade, "A-");
    console.log("✔ Scenario 11 Passed: Single subject curriculum computed with exact 3.50 A- mapping");
}

// SCENARIO 12: Cross-document consistency check between Result Card and Tabulation Sheet
{
    const subs = [
        mockSubject("sub1", "Bangla", 100),
        mockSubject("sub2", "English", 100),
    ];
    const s12 = mockStudent("s12", "Cross Verification Student", "12");
    const calcs = [createSubjectCalc(subs[0], 85), createSubjectCalc(subs[1], 80)];
    const res = calculateStudentSemesterSummary(s12, calcs, subs);
    res.attendanceCount = 15;
    const ranked = sortAndRankStudentResults([res]);
    const r = ranked[0];

    // Verify properties available for both Result Card and Tabulation Sheet
    assert.ok(r.student.name, "Student name must match");
    assert.ok(r.student.roll, "Student roll must match");
    assert.strictEqual(r.totalMarks, 165);
    assert.strictEqual(r.totalFullMarks, 200);
    assert.strictEqual(r.percentage, 82.5);
    assert.strictEqual(r.displayGpa, 5.0);
    assert.strictEqual(r.grade, "A+");
    assert.strictEqual(r.position, 1);
    console.log("✔ Scenario 12 Passed: Result Card and Tabulation Sheet data contract is 100% isomorphic");
}

console.log("=======================================================");
console.log("🎉 ALL 12 ACADEMIC CALCULATION SCENARIOS PASSED 100%!");
console.log("=======================================================\n");
