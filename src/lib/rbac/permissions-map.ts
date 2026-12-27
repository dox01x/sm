export interface PermissionMatrixRow {
  module: string;
  moduleKey: string;
  category?: string;
  pathPrefix?: string;
  super_admin: boolean;
  admin: boolean;
  exam_controller: boolean;
  class_teacher: boolean;
  accountant: boolean;
}

export interface DynamicModuleDef {
  moduleKey: string;
  label: string;
  category: string;
  pathPrefix: string;
}

export const DYNAMIC_PERMISSION_MODULES: readonly DynamicModuleDef[] = [
  { moduleKey: "dashboard", label: "Dashboard Overview", category: "Main", pathPrefix: "/dashboard" },
  { moduleKey: "calendar", label: "Academic Calendar", category: "Administration", pathPrefix: "/administration/calendar" },
  { moduleKey: "messages", label: "Messages Center", category: "Administration", pathPrefix: "/administration/messages" },
  { moduleKey: "notices", label: "Notice Board", category: "Administration", pathPrefix: "/administration/notice" },
  { moduleKey: "students", label: "Student Lifecycle & Admission", category: "Academic", pathPrefix: "/students" },
  { moduleKey: "attendance", label: "Attendance, Biometric & Leave", category: "Academic", pathPrefix: "/attendance" },
  { moduleKey: "classes", label: "Classes & Sections", category: "Academic", pathPrefix: "/classes" },
  { moduleKey: "subjects", label: "Subjects Configuration", category: "Academic", pathPrefix: "/subjects" },
  { moduleKey: "teachers", label: "Teachers & Subject Assignment", category: "Academic", pathPrefix: "/teachers" },
  { moduleKey: "routine", label: "Class Routine", category: "Academic", pathPrefix: "/administration/routine" },
  { moduleKey: "courses", label: "Independent Courses", category: "Academic", pathPrefix: "/courses" },
  { moduleKey: "exams", label: "Exam Setup, Rooms & Duties", category: "Examination", pathPrefix: "/exams" },
  { moduleKey: "marks", label: "Marks Entry & Import", category: "Examination", pathPrefix: "/marks" },
  { moduleKey: "results", label: "Results, Marksheets & Rules", category: "Examination", pathPrefix: "/results" },
  { moduleKey: "exam_schedule", label: "Exam Schedule", category: "Examination", pathPrefix: "/administration/exam-schedule" },
  { moduleKey: "finance", label: "Accounting, Wallets & Closing", category: "Finance", pathPrefix: "/finance" },
  { moduleKey: "tuition", label: "Fees, Discounts & Receipts", category: "Finance", pathPrefix: "/finance/tuition" },
  { moduleKey: "payroll", label: "Payroll & Salary Vouchers", category: "Finance", pathPrefix: "/finance/payroll" },
  { moduleKey: "reports", label: "Reports & Analytics", category: "Reports", pathPrefix: "/reports" },
  { moduleKey: "staff", label: "Office Staff", category: "Administration", pathPrefix: "/administration/staff" },
  { moduleKey: "teacher_shift", label: "Teacher Shifts & Duty Roster", category: "Administration", pathPrefix: "/administration/teacher-shift" },
  { moduleKey: "certificates", label: "Certificate Suite & Clearance", category: "Administration", pathPrefix: "/certificates" },
  { moduleKey: "promotion", label: "Student Promotion", category: "Administration", pathPrefix: "/promotion" },
  { moduleKey: "settings", label: "System Settings & Integrations", category: "Settings", pathPrefix: "/settings" },
  { moduleKey: "users", label: "User Management", category: "Settings", pathPrefix: "/settings/users" },
  { moduleKey: "roles", label: "Roles & Permissions", category: "Settings", pathPrefix: "/settings/permissions" },
  { moduleKey: "activity_log", label: "Activity Log", category: "Settings", pathPrefix: "/settings/activity-log" },
];

export const CANONICAL_PERMISSION_MATRIX: readonly PermissionMatrixRow[] = [
  { module: "Dashboard Overview", moduleKey: "dashboard", category: "Main", pathPrefix: "/dashboard", super_admin: true, admin: true, exam_controller: true, class_teacher: true, accountant: true },
  { module: "Academic Calendar", moduleKey: "calendar", category: "Administration", pathPrefix: "/administration/calendar", super_admin: true, admin: true, exam_controller: true, class_teacher: true, accountant: true },
  { module: "Messages Center", moduleKey: "messages", category: "Administration", pathPrefix: "/administration/messages", super_admin: true, admin: true, exam_controller: true, class_teacher: true, accountant: true },
  { module: "Student Management & Admissions", moduleKey: "students", category: "Academic", pathPrefix: "/students", super_admin: true, admin: true, exam_controller: false, class_teacher: true, accountant: false },
  { module: "Daily Attendance", moduleKey: "attendance", category: "Academic", pathPrefix: "/attendance", super_admin: true, admin: true, exam_controller: false, class_teacher: true, accountant: false },
  { module: "Classes & Sections Setup", moduleKey: "classes", category: "Academic", pathPrefix: "/classes", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false },
  { module: "Subjects Configuration", moduleKey: "subjects", category: "Academic", pathPrefix: "/subjects", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false },
  { module: "Faculty & Teachers", moduleKey: "teachers", category: "Academic", pathPrefix: "/teachers", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Class Routine & Timetable", moduleKey: "routine", category: "Academic", pathPrefix: "/administration/routine", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Independent Courses", moduleKey: "courses", category: "Academic", pathPrefix: "/courses", super_admin: true, admin: true, exam_controller: false, class_teacher: true, accountant: false },
  { module: "Exam Setup & Term Weightage", moduleKey: "exams", category: "Examination", pathPrefix: "/exams", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false },
  { module: "Marks Entry & Bulk Import", moduleKey: "marks", category: "Examination", pathPrefix: "/marks", super_admin: true, admin: true, exam_controller: true, class_teacher: true, accountant: false },
  { module: "Results Publication & Marksheets", moduleKey: "results", category: "Examination", pathPrefix: "/results", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false },
  { module: "Exam Schedule & Shifts", moduleKey: "exam_schedule", category: "Examination", pathPrefix: "/administration/exam-schedule", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false },
  { module: "Fee Collection & Tuition", moduleKey: "tuition", category: "Finance", pathPrefix: "/finance/tuition", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: true },
  { module: "Salary, Expense & Daily Closing", moduleKey: "finance", category: "Finance", pathPrefix: "/finance", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: true },
  { module: "Reports & Analytics Hub", moduleKey: "reports", category: "Reports", pathPrefix: "/reports", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: true },
  { module: "Administrative Staff", moduleKey: "staff", category: "Administration", pathPrefix: "/administration/staff", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Notice Board", moduleKey: "notices", category: "Administration", pathPrefix: "/administration/notice", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Teacher Shifts & Duty", moduleKey: "teacher_shift", category: "Administration", pathPrefix: "/administration/teacher-shift", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Certificate Suite & Verification", moduleKey: "certificates", category: "Administration", pathPrefix: "/certificates", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false },
  { module: "Student Promotion", moduleKey: "promotion", category: "Administration", pathPrefix: "/promotion", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "System Settings & Policies", moduleKey: "settings", category: "Settings", pathPrefix: "/settings", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "User Accounts & Role Assignment", moduleKey: "users", category: "Settings", pathPrefix: "/settings/users", super_admin: true, admin: false, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Roles & Permissions", moduleKey: "roles", category: "Settings", pathPrefix: "/settings/permissions", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
  { module: "Activity Log", moduleKey: "activity_log", category: "Settings", pathPrefix: "/settings/activity-log", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: false },
];
