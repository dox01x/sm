import fs from "fs";
import path from "path";
import {
  generateTestimonialHtml,
  generateTransferCertificateHtml,
  generateAdmitCardHtml,
  generateStudentIdCardHtml,
  generateBulkIdCardsHtml,
  generateAdmissionFormHtml,
  generateHonorCertificateHtml,
  generateStudentRosterHtml,
  type SchoolInfo,
} from "../src/lib/print-document-builder";
import {
  generateTuitionReceiptHtml,
  generateSalarySlipHtml,
} from "../src/lib/finance-receipt-template";

const OUT_DIR = path.resolve("./scratch/test-docs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const mockSchool: SchoolInfo = {
  name: "Ideal Academy High School",
  address: "12/A College Road, Dhanmondi, Dhaka-1205",
  phone: "+880 1712-345678",
  email: "info@idealacademy.edu.bd",
  website: "www.idealacademy.edu.bd",
  eiin: "108422",
  school_code: "DHA-204",
  estd: "1994",
  government_text: "Recognized by Ministry of Education, Government of Bangladesh",
};

// 1. Testimonial
const testimonialHtml = generateTestimonialHtml(
  {
    serialNo: "TEST-2026-0042",
    date: "2026-10-07",
    studentName: "Mohammad Mahir Abdullah",
    fatherName: "Abdullah Al Mamun",
    motherName: "Salma Begum",
    className: "Class 10",
    sectionName: "Science A",
    roll: "01",
    studentId: "STD-2026-1001",
    academicYear: "2026",
    characterConduct: "exemplary",
  },
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "01-testimonial.html"), testimonialHtml);

// 2. Transfer Certificate
const tcHtml = generateTransferCertificateHtml(
  {
    serialNo: "TC-2026-0019",
    date: "2026-10-07",
    studentName: "Tahmina Akter Farhana",
    fatherName: "Farhanul Islam",
    motherName: "Nasrin Sultana",
    dateOfBirth: "2011-06-20",
    admissionDate: "2020-01-10",
    lastClass: "Class 9",
    sectionName: "B",
    roll: "04",
    studentId: "STD-2026-0904",
    academicYear: "2026",
    reasonForLeaving: "Father transferred to Chattogram branch",
    characterConduct: "good",
    duesCleared: "October 2026",
  },
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "02-transfer-certificate.html"), tcHtml);

// 3. Admit Card
const admitHtml = generateAdmitCardHtml(
  {
    serialNo: "ADM-2026-0105",
    examName: "Annual Examination 2026",
    studentName: "Shafiqul Islam",
    roll: "07",
    studentId: "STD-2026-0807",
    className: "Class 8",
    sectionName: "Morning",
    academicYear: "2026",
    schedule: [
      { date: "2026-11-15", day: "Sunday", time: "10:00 AM - 01:00 PM", subject: "Bangla 1st Paper", room: "Room 201" },
      { date: "2026-11-17", day: "Tuesday", time: "10:00 AM - 01:00 PM", subject: "English 1st Paper", room: "Room 201" },
      { date: "2026-11-19", day: "Thursday", time: "10:00 AM - 01:00 PM", subject: "Mathematics", room: "Room 201" },
    ],
  },
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "03-admit-card.html"), admitHtml);

// 4. Student ID Card
const idCardHtml = generateStudentIdCardHtml(
  {
    id: "std-01",
    name: "Arifur Rahman Chowdhury",
    studentId: "STD-2026-0701",
    roll: "03",
    className: "Class 7",
    sectionName: "Padma",
    bloodGroup: "O+",
    emergencyPhone: "+880 1819-876543",
    academicYear: "2026",
    address: "House 45, Road 7, Dhanmondi, Dhaka",
  },
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "04-student-id-card.html"), idCardHtml);

// 5. Bulk Student ID Cards (A4 8 cards)
const bulkIdsHtml = generateBulkIdCardsHtml(
  Array.from({ length: 8 }, (_, i) => ({
    id: `std-bulk-${i + 1}`,
    name: `Student ${i + 1} Name`,
    studentId: `STD-2026-070${i + 1}`,
    roll: String(i + 1).padStart(2, "0"),
    className: "Class 7",
    sectionName: "A",
    bloodGroup: ["A+", "B+", "O+", "AB+"][i % 4],
    emergencyPhone: "+880 1711-000000",
    academicYear: "2026",
  })),
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "05-bulk-id-cards.html"), bulkIdsHtml);

// 6. Admission Form
const admissionFormHtml = generateAdmissionFormHtml(
  {
    formNo: "ADM-FORM-2026-089",
    applicationDate: "2026-01-10",
    seekingClass: "Class 6",
    studentName: "Sumaiya Binte Rahman",
    dateOfBirth: "2015-05-12",
    gender: "Female",
    bloodGroup: "B+",
    religion: "Islam",
    fatherName: "Mustafizur Rahman",
    fatherOccupation: "Engineer",
    fatherPhone: "+880 1715-998877",
    motherName: "Farida Yasmin",
    motherOccupation: "Teacher",
    motherPhone: "+880 1715-998878",
    presentAddress: "Plot 14, Sector 4, Uttara, Dhaka",
    permanentAddress: "Vill: Joypur, P.O: Chandpur Sadar, Chandpur",
    previousSchool: "Uttara Junior Model School",
  },
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "06-admission-form.html"), admissionFormHtml);

// 7. Honor Certificate
const honorCertHtml = generateHonorCertificateHtml(
  {
    serialNo: "HON-2026-0005",
    date: "2026-10-07",
    studentName: "Kazi Nabil Hassan",
    title: "Certificate of Academic Excellence",
    achievement:
      "for securing First Position with GPA 5.00 in the Annual Examination 2026 and exhibiting exemplary leadership and dedication to scholarly learning.",
    academicYear: "2026",
    className: "Class 10",
  },
  mockSchool
);
fs.writeFileSync(path.join(OUT_DIR, "07-honor-certificate.html"), honorCertHtml);

// 8. Student Roster / Attendance Sheet
const rosterHtml = generateStudentRosterHtml({
  school: mockSchool,
  className: "Class 9",
  sectionName: "A",
  academicYear: "2026",
  students: Array.from({ length: 25 }, (_, i) => ({
    roll: String(i + 1).padStart(2, "0"),
    student_id: `STD-2026-09${String(i + 1).padStart(2, "0")}`,
    name: `Student Sample Name ${i + 1}`,
    phone: `+880 1711-2233${String(i).padStart(2, "0")}`,
    gender: i % 2 === 0 ? "Male" : "Female",
    father_name: `Father Name ${i + 1}`,
    group_name: "Science",
  })),
});
fs.writeFileSync(path.join(OUT_DIR, "08-student-roster.html"), rosterHtml);

// 9. Tuition Receipt (Dual A5 on single A4)
const tuitionReceiptHtml = generateTuitionReceiptHtml(
  {
    school: { name: mockSchool.name!, address: mockSchool.address!, phone: mockSchool.phone! },
    receipt_number: "TR-2026-1049",
    student: {
      name: "Mahmudul Hasan Tanvir",
      roll: "05",
      student_id: "STD-2026-1005",
      class_name: "Class 10",
      section: "A",
    },
    fee_type: "Monthly Tuition Fee - October 2026",
    year: 2026,
    amount_due: 2500,
    amount_paid: 2500,
    discount: 0,
    fine: 0,
    payment_method: "CASH",
    payment_date: "2026-10-07T10:30:00Z",
    collected_by: "Accounts Office",
    status: "completed",
    is_computer_generated: true,
  },
  { format: "dual" }
);
fs.writeFileSync(path.join(OUT_DIR, "09-tuition-receipt.html"), tuitionReceiptHtml);

// 10. Salary Slip
const salarySlipHtml = generateSalarySlipHtml({
  school: { name: mockSchool.name!, address: mockSchool.address!, phone: mockSchool.phone! },
  slip_number: "PAY-2026-1002",
  staff: {
    name: "Abdur Rahim Siddique",
    designation: "Senior Assistant Teacher",
    phone: "+880 1819-001122",
  },
  month_name: "October",
  year: 2026,
  basic_salary: 32000,
  allowances: [
    { label: "House Rent", amount: 9600 },
    { label: "Medical Allowance", amount: 2500 },
    { label: "Transport Allowance", amount: 1500 },
  ],
  deductions: [
    { label: "Provident Fund", amount: 3200 },
    { label: "Tax Deduction", amount: 1200 },
  ],
  gross_salary: 45600,
  net_salary: 41200,
  payment_method: "Bank Transfer",
  payment_date: "2026-10-07",
  is_computer_generated: true,
});
fs.writeFileSync(path.join(OUT_DIR, "10-salary-slip.html"), salarySlipHtml);

console.log("Successfully generated all 10 document test templates into scratch/test-docs!");
