import assert from "node:assert/strict";
import {
  autoAllocateAntiCheating,
  assignStudentsToBenches,
  type RoomCapacity,
  type RoomStudentCandidate,
} from "../../src/lib/exam-seat-utils";
import {
  generateVisualSeatAuditHtml,
  renderRoomIsometricSvg,
  renderRoomTopDownSvg,
  type VisualRoomAuditData,
} from "../../src/lib/print/templates/seat-plan-visual";

console.log("\n==============================================================================");
console.log("🪑 VISUAL 2D/3D SEAT PLAN & ANTI-CHEATING ALLOCATOR UNIT TESTS");
console.log("==============================================================================\n");

const rooms: RoomCapacity[] = [
  { id: "r1", name: "Room 101", tables_count: 6, seats_per_table: 2, columns_count: 3, door_position: "front_left", order_index: 1, capacity: 12 },
  { id: "r2", name: "Room 102", tables_count: 6, seats_per_table: 2, columns_count: 3, door_position: "front_right", order_index: 2, capacity: 12 },
];

// 1. Anti-cheating room allocation mixes classes per room
const demands = [
  { class_id: "c6", section_id: "sA", student_count: 10 },
  { class_id: "c7", section_id: "sB", student_count: 10 },
];
const allocs = autoAllocateAntiCheating(demands, rooms, "interleave");
const r1Allocs = allocs.filter((a) => a.room_id === "r1");
assert.equal(r1Allocs.length, 2, "Room 101 should receive both Class 6 and Class 7 for anti-cheating");
assert.equal(r1Allocs.reduce((s, a) => s + a.allocated_students, 0), 12, "Room 101 should fill 12 capacity");

// 2. Bench assignment alternates classes across Left & Right seats on every bench
const candidates: RoomStudentCandidate[] = [
  ...Array.from({ length: 6 }, (_, i) => ({
    roll: String(i + 1),
    name: `Six Student ${i + 1}`,
    classId: "c6",
    sectionId: "sA",
    className: "Class 6",
    sectionName: "A",
  })),
  ...Array.from({ length: 6 }, (_, i) => ({
    roll: String(i + 1),
    name: `Seven Student ${i + 1}`,
    classId: "c7",
    sectionId: "sB",
    className: "Class 7",
    sectionName: "B",
  })),
];

const benches = assignStudentsToBenches(rooms[0], candidates, "interleave");
assert.equal(benches.length, 6);
for (const b of benches) {
  assert.ok(b.seats[0] && b.seats[1], `Bench #${b.benchNo} should have 2 seats`);
  assert.notEqual(
    b.seats[0]!.classId,
    b.seats[1]!.classId,
    `Bench #${b.benchNo} seats must belong to different classes`
  );
}

// 3. Single-class fallback separates consecutive roll numbers across bench halves
const singleClassCandidates: RoomStudentCandidate[] = Array.from({ length: 8 }, (_, i) => ({
  roll: String(i + 1),
  name: `Ten Student ${i + 1}`,
  classId: "c10",
  sectionId: "sA",
  className: "Class 10",
  sectionName: "A",
}));
const singleBenches = assignStudentsToBenches(rooms[0], singleClassCandidates, "interleave");
assert.equal(singleBenches[0].seats[0]?.roll, "1");
assert.equal(singleBenches[0].seats[1]?.roll, "5", "Consecutive rolls must not sit on same bench");

// 4. SVG generators escape XSS & render both 3D Isometric and 2D Top-Down views cleanly
const xssBenches = assignStudentsToBenches(
  rooms[0],
  [
    { roll: "101", name: "<script>alert(1)</script>", classId: "c6", sectionId: "sA", className: "Class 6", sectionName: "A" },
    { roll: "201", name: "Safe Name", classId: "c7", sectionId: "sB", className: "Class 7", sectionName: "B" },
  ],
  "interleave"
);
const roomAudit: VisualRoomAuditData = {
  roomId: "r1",
  roomName: "Room 101",
  capacity: 12,
  tablesCount: 6,
  seatsPerTable: 2,
  columnsCount: 3,
  doorPosition: "front_left",
  benches: xssBenches,
  legend: [
    { classKey: "c6::sA", className: "Class 6", sectionName: "A", count: 1, rollRange: "101", colorIndex: 0 },
    { classKey: "c7::sB", className: "Class 7", sectionName: "B", count: 1, rollRange: "201", colorIndex: 1 },
  ],
  totalSeated: 2,
};

const isoSvg = renderRoomIsometricSvg(roomAudit);
assert.ok(isoSvg.includes("<svg") && isoSvg.includes("BENCH #1"), "3D Isometric SVG must render benches");
assert.ok(isoSvg.includes("R-101") && isoSvg.includes("R-201"), "3D Isometric SVG must display rolls");
assert.ok(!isoSvg.includes("<script>alert(1)</script>"), "3D Isometric SVG must escape XSS");

const topSvg = renderRoomTopDownSvg(roomAudit);
assert.ok(topSvg.includes("<svg") && topSvg.includes("B-01"), "2D Top-Down SVG must render bench badges");
assert.ok(topSvg.includes("Roll: 101") && topSvg.includes("Roll: 201"), "2D Top-Down SVG must display rolls");
assert.ok(!topSvg.includes("<script>alert(1)</script>"), "2D Top-Down SVG must escape XSS");

// 5. Full print HTML renders clean Student Seat Audit map + optional Page-2 Signature Roster
const html3d = generateVisualSeatAuditHtml([roomAudit], { name: "Model Academy", current_academic_year: "2026" }, {
  examName: "Annual Examination",
  examId: "exam-123456",
  shiftLabel: "Morning (9:00 AM - 12:00 PM)",
  academicYear: "2026",
  viewMode: "isometric3d",
  seatingStrategy: "interleave",
  includeSignatureRoster: true,
});
assert.ok(html3d.includes("STUDENT SEAT AUDIT"));
assert.ok(!html3d.includes("VERIFICATION SHEET"));
assert.ok(html3d.includes("Annual Examination — 2026"));
assert.ok(html3d.includes("<strong>HALL NO.:</strong> Room 101"));
assert.ok(html3d.includes("<strong>CLASS:</strong> Class 6 (A), Class 7 (B)"));
assert.ok(html3d.includes("<strong>SHIFT:</strong> Morning (9:00 AM - 12:00 PM)"));
assert.ok(html3d.includes("CANDIDATE ATTENDANCE &amp; SIGNATURE ROSTER"));
assert.ok(!/[\u0980-\u09FF]/.test(html3d), "Visual seat audit HTML must be 100% English");

const html2dNoRoster = generateVisualSeatAuditHtml([roomAudit], { name: "Model Academy" }, {
  examName: "Annual Examination 2026",
  examId: "exam-123456",
  shiftLabel: "Morning (9:00 AM - 12:00 PM)",
  academicYear: "2026",
  viewMode: "topdown2d",
  seatingStrategy: "sequential",
  includeSignatureRoster: false,
});
assert.ok(html2dNoRoster.includes("STUDENT SEAT AUDIT"));
assert.ok(!html2dNoRoster.includes("CLASS LEGEND"));
assert.ok(!html2dNoRoster.includes("ABSENTEE ROLL NUMBERS"));
assert.ok(!html2dNoRoster.includes("Room Invigilator"));
assert.ok(!html2dNoRoster.includes("Hall Controller"));
assert.ok(!html2dNoRoster.includes("SEATED:"));
assert.ok(!html2dNoRoster.includes("LAYOUT:"));
assert.ok(!html2dNoRoster.includes("CANDIDATE ATTENDANCE &amp; SIGNATURE ROSTER"));
assert.ok(/@bottom-right\s*\{\s*content:\s*none;\s*\}/.test(html2dNoRoster));

console.log("  ✔ [PASS] Anti-cheating interleaving, 3D Isometric SVG, 2D Top-Down SVG, and print HTML verified\n");
