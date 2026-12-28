import assert from "node:assert/strict";
import {
  generateHallAttendanceSheetHtml,
  type HallAttendanceRoomData,
} from "../../src/lib/print/templates/hall-attendance-sheet";

const sampleSchool = {
  name: "Basurhat Model Madrasah",
  address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
  established_year: "2012",
  principal_name: "Maulana Abdul Karim",
};

const sampleRooms: HallAttendanceRoomData[] = [
  {
    roomId: "room-101",
    roomName: "Room 101",
    capacity: 30,
    totalSeated: 4,
    groups: [
      {
        classId: "cls-6",
        sectionId: "sec-6a",
        className: "Class 6",
        sectionName: "Section A",
        subjectName: "Mathematics",
        rollRange: "1–2",
        candidates: [
          { roll: "1", name: "Abdullah Al Mamun", className: "Class 6", sectionName: "Section A" },
          { roll: "2", name: "Tahmid Hasan", className: "Class 6", sectionName: "Section A" },
        ],
      },
      {
        classId: "cls-8",
        sectionId: "sec-8b",
        className: "Class 8",
        sectionName: "Section B",
        subjectName: "English 1st Paper",
        rollRange: "11–12",
        candidates: [
          { roll: "11", name: "Sadia Afrin", className: "Class 8", sectionName: "Section B" },
          { roll: "12", name: "Nusrat <Jahan>", className: "Class 8", sectionName: "Section B" },
        ],
      },
    ],
  },
];

// 1. Separate sheet per class mode
{
  const html = generateHallAttendanceSheetHtml(sampleRooms, sampleSchool, {
    examName: "Annual Examination",
    shiftLabel: "Morning Shift (9:00 AM – 12:00 PM)",
    examDateLabel: "Mon, 28 Dec 2026",
    academicYear: "2026",
    layoutMode: "per-class-section",
  });

  const pageMatches = html.match(/class="pd-page pd-has-page"/g) || [];
  assert.equal(pageMatches.length, 2, "Expected 2 separate pages (one per class/section)");
  assert.ok(html.includes("EXAM HALL ATTENDANCE &amp; SIGNATURE SHEET"), "Missing document title");
  assert.ok(html.includes("Room 101"), "Missing hall name");
  assert.ok(html.includes("Mon, 28 Dec 2026"), "Missing exam date");
  assert.ok(html.includes("Mathematics"), "Missing Class 6 subject");
  assert.ok(html.includes("English 1st Paper"), "Missing Class 8 subject");
  assert.ok(html.includes("Abdullah Al Mamun"), "Missing student name");
  assert.ok(html.includes("Class 6 (A)"), "Missing formatted class & section");
  assert.ok(html.includes("Candidate Signature"), "Missing signature column header");
  assert.ok(html.includes("pd-has-sign-cell"), "Missing signature writing cells");
  assert.ok(html.includes("Absent Roll No(s):"), "Missing absent roll tally line");
  assert.ok(html.includes("Room Invigilator"), "Missing invigilator signature block");
  assert.ok(html.includes("Hall Controller"), "Missing hall controller signature block");
  assert.ok(html.includes("Nusrat &lt;Jahan&gt;"), "Student names must be HTML-escaped");
  assert.ok(!/[\u0980-\u09FF]/.test(html), "Strictly English policy violated: found Bengali script");
}

// 2. Combined per hall mode
{
  const html = generateHallAttendanceSheetHtml(sampleRooms, sampleSchool, {
    examName: "Annual Examination",
    shiftLabel: "Morning Shift (9:00 AM – 12:00 PM)",
    examDateLabel: "Mon, 28 Dec 2026",
    academicYear: "2026",
    layoutMode: "per-hall",
  });

  const pageMatches = html.match(/class="pd-page pd-has-page"/g) || [];
  assert.equal(pageMatches.length, 1, "Expected 1 combined page for Room 101");
  const groupBars = html.match(/class="pd-has-group-bar"/g) || [];
  assert.equal(groupBars.length, 2, "Expected 2 class/section group headers inside Room 101");
  assert.ok(html.includes("Mathematics"), "Missing Class 6 subject in combined hall view");
  assert.ok(html.includes("English 1st Paper"), "Missing Class 8 subject in combined hall view");
}

// 3. Blank date, blank subject, and empty student names (must stay completely blank — no dots)
{
  const blankRooms: HallAttendanceRoomData[] = [
    {
      ...sampleRooms[0],
      roomName: "201",
      groups: [
        {
          ...sampleRooms[0].groups[0],
          subjectName: null,
          candidates: [
            { roll: "1", name: "", className: "Four", sectionName: "Girls" },
            { roll: "2", name: "   ", className: "Four", sectionName: "Girls" },
          ],
        },
      ],
    },
  ];
  const html = generateHallAttendanceSheetHtml(blankRooms, sampleSchool, {
    examName: "3rd SEMESTER",
    shiftLabel: "Shift 2 (11:30 AM – 2:30 PM)",
    examDateLabel: null,
    academicYear: "2026",
    layoutMode: "per-class-section",
  });

  assert.ok(html.includes("pd-has-masthead"), "Missing redesigned pure-black Hall masthead");
  assert.ok(html.includes("pd-has-hall-code--lg"), "Short room codes like 201 should use large masthead typography");
  assert.ok(html.includes("pd-has-write-line"), "Blank date/subject must render write-in lines");
  assert.ok(!html.includes("pd-has-blank-name"), "Empty student names must NOT render dotted lines");
  assert.ok(html.includes('<td class="pd-has-name" data-emphasis="true"></td>'), "Empty student name cell must be completely blank");
  assert.ok(!html.includes("pd-minimal-bg"), "Monochrome print sheet must omit faint grey background watermark");
}

console.log("PASS: hall-attendance-sheet.test.ts (all 3 suites passed)");
