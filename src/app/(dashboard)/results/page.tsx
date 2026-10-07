"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { escapeHtml } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { printHtml } from "@/lib/print-utils";
import {
    MARK_COLUMNS,
    STUDENT_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Exam, Student, Subject, Mark, GradingRule, SchoolInfo, ExamSubjectConfig } from "@/lib/database.types";
import { getCachedClasses, getCachedExams, getCachedGradingRules, getCachedSchoolInfo, getCachedExamConfigs, getCachedSections } from "@/lib/cache/master-data-cache";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarChart as ChartBar, Printer, Eye, AlertCircle as WarningCircle, Download as DownloadSimple, X, Megaphone, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle, DialogClose } from "@/components/ui/dialog";
import {
    calculateSubjectGrade,
    calculateStudentSemesterSummary,
    calculateStudentFinalSummary,
    sortAndRankStudentResults,
    getPositionSuffix,
    getGradeBadgeStyle,
    type StudentRankedResult,
    type StudentSubjectCalculation,
} from "@/lib/academic-calculator";
import { SEMESTER_WEIGHTS, ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";

const FINAL_RESULT_ID = "__final_result__";

export default function ResultsPage() {
    const [classes, setClasses] = useState<Class[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [exams, setExams] = useState<Exam[]>([]);
    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [selectedExam, setSelectedExam] = useState("");
    const [results, setResults] = useState<StudentRankedResult[]>([]);
    const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [examSubjectConfigs, setExamSubjectConfigs] = useState<ExamSubjectConfig[]>([]);
    const [processing, setProcessing] = useState(false);
    const [generated, setGenerated] = useState(false);
    const [reportStudent, setReportStudent] = useState<StudentRankedResult | null>(null);
    const [currentClassSubjects, setCurrentClassSubjects] = useState<Subject[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedAcademicYear, setSelectedAcademicYear] = useState(new Date().getFullYear().toString());

    const supabase = useMemo(() => createClient(), []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const [cData, eData, gData, sData, cfgData] = await Promise.all([
                getCachedClasses(),
                getCachedExams(),
                getCachedGradingRules(),
                getCachedSchoolInfo(),
                getCachedExamConfigs(),
            ]);
            if (cancelled) return;
            setClasses(cData);
            setExams(eData);
            setGradingRules(gData);
            if (sData) {
                setSchoolInfo(sData);
                if (sData.current_academic_year) {
                    setSelectedAcademicYear(sData.current_academic_year);
                }
            }
            setExamSubjectConfigs(cfgData);
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!selectedClass) { setSections([]); setSelectedSection(""); return; }
        let cancelled = false;
        (async () => {
            const sData = await getCachedSections(selectedClass);
            if (cancelled) return;
            setSections(sData);
            setSelectedSection("");
        })();
        return () => {
            cancelled = true;
        };
    }, [selectedClass]);

    const isFinal = selectedExam === FINAL_RESULT_ID;
    const selectedExamObj = exams.find((e) => e.id === selectedExam);
    const isMCT = selectedExamObj?.exam_type === "mct";
    const isSemester = selectedExamObj?.exam_type === "semester";
    const pairedMctExam = isSemester ? exams.find((e) => e.exam_type === "mct" && e.term === selectedExamObj?.term) : null;
    const showPosition = !isMCT;

    const academicYearOptions = useMemo(() => {
        const y = new Date().getFullYear();
        const options: string[] = [];
        for (let i = y - 2; i <= y + 1; i++) options.push(i.toString());
        return options;
    }, []);

    // ── Generate semester result for students ──
    const generateSemesterResult = useCallback(
        async (examId: string, students: Student[], subjects: Subject[]): Promise<StudentRankedResult[]> => {
            const exam = exams.find((e) => e.id === examId);
            if (!exam) return [];
            const pairedMct = exam.exam_type === "semester" ? exams.find((e) => e.exam_type === "mct" && e.term === exam.term) : null;
            const { data: directMarks } = await supabase
                .from("marks")
                .select(MARK_COLUMNS)
                .eq("exam_id", examId)
                .eq("academic_year", selectedAcademicYear)
                .in("student_id", students.map((s) => s.id));
            let mctMarks: Mark[] = [];
            if (pairedMct) {
                const { data } = await supabase
                    .from("marks")
                    .select(MARK_COLUMNS)
                    .eq("exam_id", pairedMct.id)
                    .eq("academic_year", selectedAcademicYear)
                    .in("student_id", students.map((s) => s.id));
                mctMarks = data || [];
            }

            return students.map((student) => {
                const studentGroup = student.group_name || "None";
                const applicableSubjects = subjects.filter(
                    (s) => !s.group_name || s.group_name === "Common" || s.group_name === studentGroup
                );

                const subjectResults: StudentSubjectCalculation[] = applicableSubjects.map((subject) => {
                    let wO = 0;
                    const wF = subject.full_marks;
                    let mark: Mark | null = null;
                    let mctO: number | undefined = undefined;
                    let semO: number | undefined = undefined;

                    if (pairedMct) {
                        const mC = examSubjectConfigs.find((c) => c.exam_id === pairedMct.id && c.subject_id === subject.id);
                        const sC = examSubjectConfigs.find((c) => c.exam_id === examId && c.subject_id === subject.id);
                        const hasMctMarks = mctMarks.some((m) => m.subject_id === subject.id);
                        const hasMctConfig = !!mC;

                        if (hasMctConfig || hasMctMarks) {
                            const mM = mctMarks.find((m) => m.student_id === student.id && m.subject_id === subject.id);
                            const sM = (directMarks || []).find((m) => m.student_id === student.id && m.subject_id === subject.id);
                            mctO = mM?.total ?? 0;
                            semO = sM?.total ?? 0;
                            const mctW = mC?.weight_percent ?? 100;
                            const semW = sC?.weight_percent ?? 100;
                            wO = ((mctO ?? 0) * (mctW / 100)) + ((semO ?? 0) * (semW / 100));
                            mark = {
                                id: "",
                                student_id: student.id,
                                subject_id: subject.id,
                                exam_id: examId,
                                academic_year: selectedAcademicYear,
                                theory: null,
                                mcq: null,
                                practical: null,
                                total: wO,
                                created_at: "",
                            };
                        } else {
                            const sC = examSubjectConfigs.find((c) => c.exam_id === examId && c.subject_id === subject.id);
                            const semW = sC?.weight_percent ?? 100;
                            mark = (directMarks || []).find((m) => m.student_id === student.id && m.subject_id === subject.id) || null;
                            semO = mark?.total ?? 0;
                            wO = (semO ?? 0) * (semW / 100);
                        }
                    } else {
                        const sC = examSubjectConfigs.find((c) => c.exam_id === examId && c.subject_id === subject.id);
                        const semW = sC?.weight_percent ?? 100;
                        mark = (directMarks || []).find((m) => m.student_id === student.id && m.subject_id === subject.id) || null;
                        semO = mark?.total ?? 0;
                        wO = (semO ?? 0) * (semW / 100);
                    }

                    wO = Math.round(wO * 100 + 0.0001) / 100;
                    const gradeInfo = calculateSubjectGrade(wO, subject.full_marks, gradingRules);
                    return {
                        subject,
                        mark,
                        grade: gradeInfo.grade,
                        gradePoint: gradeInfo.gradePoint,
                        effectiveFullMarks: wF,
                        weightedObtained: wO,
                        weightedFull: wF,
                        mctObtained: mctO,
                        semesterObtained: semO,
                    };
                });

                return calculateStudentSemesterSummary(student, subjectResults, applicableSubjects);
            });
        },
        [exams, supabase, examSubjectConfigs, selectedAcademicYear, gradingRules]
    );

    // ── Generate Final (Annual) Result ──
    const generateFinalResult = useCallback(
        async (students: Student[], subjects: Subject[]): Promise<StudentRankedResult[]> => {
            const semExams = exams.filter((e) => e.exam_type === "semester");
            if (semExams.length === 0) {
                toast.error("No semester exams configured");
                return [];
            }

            const semResultsArr = await Promise.all(
                semExams.map((sem) => generateSemesterResult(sem.id, students, subjects))
            );

            const semResultsByTerm: Record<number, Record<string, StudentRankedResult>> = {};
            semExams.forEach((sem, i) => {
                const termNum = sem.term ?? 0;
                semResultsByTerm[termNum] = {};
                semResultsArr[i].forEach((r) => {
                    semResultsByTerm[termNum][r.student.id] = r;
                });
            });

            // Batch save semester results
            const ay = selectedAcademicYear || String(new Date().getFullYear());
            await Promise.all(
                semExams.map((sem, i) => {
                    const upserts = semResultsArr[i].map((r) => ({
                        student_id: r.student.id,
                        exam_id: sem.id,
                        academic_year: ay,
                        total_marks: r.totalMarks,
                        total_full_marks: r.totalFullMarks,
                        percentage: r.percentage,
                        gpa: r.gpa,
                        grade: r.grade,
                    }));
                    return supabase.from("results").upsert(upserts, { onConflict: "student_id,exam_id,academic_year" });
                })
            );

            return students.map((student) => {
                const studentGroup = student.group_name || "None";
                const applicableSubjects = subjects.filter(
                    (s) => !s.group_name || s.group_name === "Common" || s.group_name === studentGroup
                );
                const studentSemMap: Record<number, StudentRankedResult | undefined> = {
                    1: semResultsByTerm[1]?.[student.id],
                    2: semResultsByTerm[2]?.[student.id],
                    3: semResultsByTerm[3]?.[student.id],
                };
                return calculateStudentFinalSummary(student, applicableSubjects, studentSemMap, SEMESTER_WEIGHTS);
            });
        },
        [exams, generateSemesterResult, selectedAcademicYear, supabase]
    );

    const handleGenerate = async () => {
        if (!selectedClass || !selectedExam) return;
        setProcessing(true);

        try {
            const { data: subjectsData } = await supabase
                .from("subjects")
                .select(SUBJECT_COLUMNS)
                .eq("class_id", selectedClass)
                .order("name");
            const subjects = (subjectsData || []) as Subject[];
            if (!isFinal && !subjects.length) {
                toast.error("No subjects found for this class");
                setProcessing(false);
                return;
            }

            let studentQuery = supabase.from("students").select(STUDENT_COLUMNS).eq("class_id", selectedClass).order("roll");
            if (selectedSection && selectedSection !== "all") {
                studentQuery = studentQuery.eq("section_id", selectedSection);
            }
            const { data: students } = await studentQuery;
            let studentsToUse = ((students || []) as Student[]).sort((a, b) => {
                const na = parseInt(a.roll), nb = parseInt(b.roll);
                if (!isNaN(na) && !isNaN(nb)) return na - nb;
                return (a.roll || "").localeCompare(b.roll || "");
            });

            // Historical fallback if no active students in current class
            if (!isFinal && studentsToUse.length === 0 && subjects.length > 0) {
                const subjectIds = subjects.map((s) => s.id);
                const { data: oldMarks } = await supabase
                    .from("marks")
                    .select("student_id")
                    .eq("exam_id", selectedExam)
                    .eq("academic_year", selectedAcademicYear || "")
                    .in("subject_id", subjectIds);

                const oldStudentIds = Array.from(
                    new Set(
                        (oldMarks || [])
                            .map((m) => m.student_id)
                            .filter((id): id is string => Boolean(id))
                    )
                );
                if (oldStudentIds.length > 0) {
                    const { data: oldStudents } = await supabase
                        .from("students")
                        .select(STUDENT_COLUMNS)
                        .in("id", oldStudentIds)
                        .order("roll");
                    studentsToUse = ((oldStudents || []) as Student[]).sort((a, b) => {
                        const na = parseInt(a.roll), nb = parseInt(b.roll);
                        if (!isNaN(na) && !isNaN(nb)) return na - nb;
                        return (a.roll || "").localeCompare(b.roll || "");
                    });
                    if (studentsToUse.length > 0) {
                        toast.info("Using historical students from records for selected academic year");
                    }
                }
            }

            if (!studentsToUse.length) {
                toast.error("No students found");
                setProcessing(false);
                return;
            }
            setCurrentClassSubjects(subjects || []);

            // Attendance tie-breaker data
            const studentIds = studentsToUse.map((s) => s.id);
            const { data: attendanceData } = await supabase
                .from("attendance_records")
                .select("student_id, status")
                .in("student_id", studentIds)
                .eq("status", "P");

            const attendanceMap: Record<string, number> = {};
            if (attendanceData) {
                for (const att of attendanceData) {
                    attendanceMap[att.student_id] = (attendanceMap[att.student_id] || 0) + 1;
                }
            }

            let studentResults: StudentRankedResult[];
            const activeAcademicYear = selectedAcademicYear || schoolInfo?.current_academic_year || String(new Date().getFullYear());

            // Validate that marks exist for this academic year and selected students before computing
            const currentStudentIds = studentsToUse.map((s) => s.id);
            if (isFinal) {
                const semExamIds = exams.filter((e) => e.exam_type === "semester").map((e) => e.id);
                if (semExamIds.length > 0) {
                    const { count: finalMarksCount } = await supabase
                        .from("marks")
                        .select("id", { count: "exact", head: true })
                        .in("exam_id", semExamIds)
                        .in("student_id", currentStudentIds)
                        .eq("academic_year", activeAcademicYear);
                    if (!finalMarksCount || finalMarksCount === 0) {
                        toast.error(`No semester marks recorded for these students in academic year ${activeAcademicYear}.`);
                        setResults([]);
                        setGenerated(false);
                        setProcessing(false);
                        return;
                    }
                }
            } else {
                const examIdsToCheck = [selectedExam];
                if (pairedMctExam) examIdsToCheck.push(pairedMctExam.id);
                const { count: marksCount } = await supabase
                    .from("marks")
                    .select("id", { count: "exact", head: true })
                    .in("exam_id", examIdsToCheck)
                    .in("student_id", currentStudentIds)
                    .eq("academic_year", activeAcademicYear);
                if (!marksCount || marksCount === 0) {
                    toast.error(`No marks recorded for these students in academic year ${activeAcademicYear} in this exam.`);
                    setResults([]);
                    setGenerated(false);
                    setProcessing(false);
                    return;
                }
            }

            if (isFinal) {
                studentResults = await generateFinalResult(studentsToUse, subjects || []);
                studentResults.forEach((r) => {
                    r.attendanceCount = attendanceMap[r.student.id] || 0;
                });
                studentResults = sortAndRankStudentResults(studentResults, true);

                // Persist final results to final_results and final_result_details with accurate academic year
                const finalResultPayloads = studentResults.map((r) => ({
                    student_id: r.student.id,
                    class_id: selectedClass,
                    academic_year: activeAcademicYear,
                    total_marks: r.totalMarks,
                    total_full_marks: r.totalFullMarks,
                    percentage: r.percentage,
                    gpa: r.gpa,
                    grade: r.grade,
                    position: r.position ?? null,
                }));

                const { data: frRows } = await supabase
                    .from("final_results")
                    .upsert(finalResultPayloads, { onConflict: "student_id,class_id,academic_year" })
                    .select("id, student_id");

                if (frRows && frRows.length > 0) {
                    const frMap = new Map(frRows.map((fr) => [fr.student_id, fr.id]));
                    // Payload shape mirrors the semester breakdown rows; a single
                    // boundary cast bridges the generated-types drift here.
                    const allDetails = studentResults.flatMap((r) => {
                        const frId = frMap.get(r.student.id);
                        if (!frId || !r.semesterBreakdown) return [];
                        return r.semesterBreakdown.map((b) => ({
                            final_result_id: frId,
                            term: b.term,
                            weight_percent: b.weight,
                            marks_obtained: b.totalMarks,
                            full_marks: b.totalFullMarks,
                            percentage: b.percentage,
                            gpa: b.gpa,
                            grade: b.grade,
                        }));
                    });
                    if (allDetails.length > 0) {
                        await supabase
                            .from("final_result_details")
                            .upsert(
                                allDetails,
                                { onConflict: "final_result_id,term" }
                            );
                    }
                }
            } else {
                studentResults = await generateSemesterResult(selectedExam, studentsToUse, subjects || []);
                const upserts = studentResults.map((r) => ({
                    student_id: r.student.id,
                    exam_id: selectedExam,
                    academic_year: activeAcademicYear,
                    total_marks: r.totalMarks,
                    total_full_marks: r.totalFullMarks,
                    percentage: r.percentage,
                    gpa: r.gpa,
                    grade: r.grade,
                }));
                await supabase.from("results").upsert(upserts, { onConflict: "student_id,exam_id,academic_year" });

                studentResults.forEach((r) => {
                    r.attendanceCount = attendanceMap[r.student.id] || 0;
                });

                if (showPosition) {
                    studentResults = sortAndRankStudentResults(studentResults, false);
                }
            }

            setResults(studentResults.sort((a, b) => parseInt(a.student.roll) - parseInt(b.student.roll)));
            setGenerated(true);
            toast.success(`Results computed successfully for ${studentResults.length} students`);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to compute results");
        } finally {
            setProcessing(false);
        }
    };

    const filteredResults = results.filter((r) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return r.student.name.toLowerCase().includes(q) || r.student.roll.toLowerCase().includes(q);
    });

    const generateCardHtml = (r: StudentRankedResult) => {
        const cn = escapeHtml(classes.find((c) => c.id === selectedClass)?.name || "");
        const sn = escapeHtml(sections.find((s) => s.id === r.student.section_id)?.name || "");
        const en = escapeHtml(isFinal ? "Final Result" : selectedExamObj?.name || "");
        const studentName = escapeHtml(r.student.name);
        const studentRoll = escapeHtml(r.student.roll);
        const schoolName = escapeHtml(schoolInfo?.name || "Academic Institution");
        const schoolAddress = escapeHtml(schoolInfo?.address);
        const schoolPhone = escapeHtml(schoolInfo?.phone);
        const schoolEmail = escapeHtml(schoolInfo?.email);
        const schoolHeaderMeta = [
            schoolAddress,
            schoolPhone ? `Phone: <span class="num">${schoolPhone}</span>` : "",
            schoolEmail ? `Email: ${schoolEmail}` : ""
        ].filter(Boolean).join(" &bull; ");

        const grading100Map = new Map<string, GradingRule>();
        const sourceRules = gradingRules.length > 0 ? gradingRules : (ALL_DEFAULT_GRADING as unknown as GradingRule[]);
        sourceRules
            .filter((g) => g.marks_category === 100)
            .forEach((g) => {
                if (!grading100Map.has(g.grade)) {
                    grading100Map.set(g.grade, g);
                }
            });
        const grading100 = Array.from(grading100Map.values()).sort((a, b) => b.min_marks - a.min_marks);

        let gradingHtml = "";
        if (grading100.length > 0) {
            gradingHtml = `<div class="slabel">Grading Scale Reference</div><table class="gtbl"><tr>${grading100.map((g) => `<th>${g.grade}</th>`).join("")}</tr><tr>${grading100.map((g) => `<td>${g.min_marks}-${g.max_marks}%</td>`).join("")}</tr><tr>${grading100.map((g) => `<td>GP ${g.grade_point}</td>`).join("")}</tr></table>`;
        }

        let marksHtml = "";
        if (!isFinal && r.subjects.length > 0) {
            const allSubs = r.subjects;
            const hasMctCols = !!pairedMctExam;

            const rows = allSubs.map((s, i) => {
                const mctTd = hasMctCols
                    ? `<td style="text-align:center">${s.mctObtained !== undefined ? s.mctObtained : "—"}</td><td style="text-align:center">${s.semesterObtained !== undefined ? s.semesterObtained : "—"}</td>`
                    : "";
                return `<tr class="${i % 2 === 0 ? "e" : "o"}"><td style="text-align:center;font-weight:600">${i + 1}</td><td style="text-align:left !important;font-weight:600">${escapeHtml(s.subject.name)}${s.subject.is_optional ? ' <span style="color:#555555;font-size:8pt;font-weight:600">(Optional)</span>' : ""}</td><td style="text-align:center">${s.weightedFull}</td>${mctTd}<td style="text-align:center;font-weight:700">${s.weightedObtained}</td><td style="text-align:center;font-weight:700">${escapeHtml(s.grade)}</td><td style="text-align:center;font-weight:600">${s.gradePoint.toFixed(2)}</td></tr>`;
            }).join("");

            const tObt = allSubs.reduce((sum, s) => sum + s.weightedObtained, 0);
            const tFull = allSubs.reduce((sum, s) => sum + s.weightedFull, 0);
            const tGp = allSubs.reduce((sum, s) => sum + s.gradePoint, 0);
            const tMct = allSubs.reduce((sum, s) => sum + (s.mctObtained || 0), 0);
            const tSem = allSubs.reduce((sum, s) => sum + (s.semesterObtained || 0), 0);

            const mctTh = hasMctCols ? `<th style="text-align:center;width:45px">MCT</th><th style="text-align:center;width:55px">Semester</th>` : "";
            const mctTotTd = hasMctCols ? `<td style="text-align:center">${Math.round(tMct * 100) / 100}</td><td style="text-align:center">${Math.round(tSem * 100) / 100}</td>` : "";

            marksHtml = `<div class="slabel">Subject Results &amp; Marks Distribution</div><table class="mtbl"><thead><tr><th style="text-align:center;width:30px">SL</th><th style="text-align:left !important">Subject</th><th style="text-align:center;width:45px">Full</th>${mctTh}<th style="text-align:center;width:55px">Total</th><th style="text-align:center;width:45px">Grade</th><th style="text-align:center;width:45px">GP</th></tr></thead><tbody>${rows}<tr class="tot"><td colspan="2" style="text-align:left !important">Total</td><td style="text-align:center">${tFull}</td>${mctTotTd}<td style="text-align:center">${Math.round(tObt * 100) / 100}</td><td style="text-align:center">—</td><td style="text-align:center">${tGp.toFixed(2)}</td></tr></tbody></table>`;
        }

        let breakdownHtml = "";
        const hasOptional = currentClassSubjects.some((s) => s.is_optional);
        if (isFinal && r.semesterBreakdown) {
            const semLabels: Record<number, string> = { 1: "1st Semester", 2: "2nd Semester", 3: "3rd Semester" };
            const bRows = r.semesterBreakdown.map((b, i) => {
                const wm = Math.round(b.totalMarks * (b.weight / 100) * 100 + 0.0001) / 100;
                const wg = Math.round(b.gpa * (b.weight / 100) * 100 + 0.0001) / 100;
                return `<tr class="${i % 2 === 0 ? "e" : "o"}"><td style="text-align:center">${semLabels[b.term] || b.term}</td><td style="text-align:center">${b.weight.toFixed(2)}%</td><td style="text-align:center">${b.totalMarks}</td>${hasOptional ? `<td style="text-align:center">${b.baseGpa.toFixed(2)}</td>` : ""}<td style="text-align:center">${b.gpa.toFixed(2)}</td><td style="text-align:center">${wm}</td><td style="text-align:center">${wg.toFixed(2)}</td></tr>`;
            }).join("");
            const totalRaw = r.semesterBreakdown.reduce((s, b) => s + b.totalMarks, 0);
            const totalRawBaseGpa = r.semesterBreakdown.reduce((s, b) => s + b.baseGpa, 0);
            const totalRawGpa = r.semesterBreakdown.reduce((s, b) => s + b.gpa, 0);
            const totalWm = r.semesterBreakdown.reduce((s, b) => s + Math.round(b.totalMarks * (b.weight / 100) * 100 + 0.0001) / 100, 0);
            const totalWg = r.semesterBreakdown.reduce((s, b) => s + Math.round(b.gpa * (b.weight / 100) * 100 + 0.0001) / 100, 0);
            breakdownHtml = `<div class="slabel">Semester Weighted Performance Breakdown</div><table class="mtbl"><thead><tr><th style="text-align:center">Semester</th><th style="text-align:center">Weight</th><th style="text-align:center">Raw Total</th>${hasOptional ? '<th style="text-align:center">Raw Base GPA</th>' : ""}<th style="text-align:center">${hasOptional ? "Raw Final GPA" : "Raw GPA"}</th><th style="text-align:center">Weighted Marks</th><th style="text-align:center">${hasOptional ? "Weighted Final GPA" : "Weighted GPA"}</th></tr></thead><tbody>${bRows}<tr class="tot"><td style="text-align:center">Final</td><td style="text-align:center">100.00%</td><td style="text-align:center">${Math.round(totalRaw * 100) / 100}</td>${hasOptional ? `<td style="text-align:center">${Math.round(totalRawBaseGpa * 100) / 100}</td>` : ""}<td style="text-align:center">${Math.round(totalRawGpa * 100) / 100}</td><td style="text-align:center">${Math.round(totalWm * 100) / 100}</td><td style="text-align:center">${Math.round(totalWg * 100) / 100}</td></tr></tbody></table>`;
        }

        const posHtml = (showPosition || isFinal)
            ? `<tr><td class="lb">Position</td><td class="vl num">${r.position ? getPositionSuffix(r.position) : "—"}</td><td class="lb">Total Students</td><td class="vl num">${results.length}</td></tr>`
            : "";

        const css = `
@import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap');
.rc-view {
    --p-font-serif: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --p-font-sans: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --p-font-mono: 'Source Sans 3', var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --p-ink: #111111;
    --p-ink-2: #333333;
    --p-ink-3: #555555;
    --p-rule: #111111;
    --p-hair: #666666;
    --p-fill: #F2F2F2;
    --p-fill-2: #E6E6E6;
    --p-accent: #155E47;
    --p-border: #CBD5E1;
    color: #111111;
    background: #ffffff;
}
.rc-view * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
    font-family: var(--p-font-serif);
}
.rc-view, .rc-view .pg {
    font-family: var(--p-font-serif);
    color: #111111;
    font-size: 10pt;
    line-height: 1.4;
}
.rc-view .pg {
    max-width: 720px;
    margin: 0 auto;
    padding: 6mm 8mm;
    background: #ffffff;
    page-break-inside: avoid;
    break-inside: avoid;
}
.rc-view .tb, .rc-view .bb { display: none; }
.rc-view .hdr {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin-bottom: 2mm;
    text-align: left;
}
.rc-view .hdr img {
    height: 60px;
    max-height: 60px;
    width: auto;
    max-width: 120px;
    object-fit: contain;
    margin: 0;
    display: block;
    flex-shrink: 0;
}
.rc-view .hdr-info { text-align: left; }
.rc-view .hdr h1 {
    font-family: var(--p-font-serif) !important;
    font-size: 16pt;
    font-weight: 700;
    color: #111111;
    letter-spacing: 0.3px;
    line-height: 1.2;
    margin: 0;
    text-transform: uppercase;
}
.rc-view .hdr .ad {
    font-size: 8.5pt;
    font-weight: 500;
    color: #333333;
    margin-top: 1mm;
    line-height: 1.35;
}
.rc-view .hdr .ct {
    font-size: 8pt;
    font-weight: 500;
    color: #555555;
    margin-top: 0.5mm;
    line-height: 1.35;
}
.rc-view .double-rule {
    position: relative;
    width: 100%;
    margin-top: 2.5mm;
    margin-bottom: 3.5mm;
    border-top: 1pt solid #111111;
}
.rc-view .tbar {
    text-align: center;
    margin-top: 2mm;
    margin-bottom: 4mm;
}
.rc-view .tbar h2 {
    font-family: var(--p-font-serif) !important;
    font-size: 13.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #111111;
    line-height: 1.25;
}
.rc-view .tbar .en {
    font-size: 9.5pt;
    font-weight: 700;
    color: #155E47;
    margin-top: 1mm;
    line-height: 1.25;
}
.rc-view .tbar .yr {
    font-size: 8.5pt;
    font-weight: 600;
    color: #555555;
    margin-top: 0.5mm;
    line-height: 1.25;
}
.rc-view .title-accent {
    width: 30mm;
    height: 1.2mm;
    background-color: #155E47;
    margin: 1.5mm auto 0 auto;
    border-radius: 0.5px;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
}
.rc-view .itbl {
    width: 100%;
    border-collapse: collapse;
    margin: 3mm 0 4mm 0;
    font-size: 9pt;
    border: 0.75pt solid #111111;
}
.rc-view .itbl td {
    padding: 1.8mm 2.5mm;
    border: 0.25pt solid #CBD5E1;
    line-height: 1.35;
    color: #111111;
    white-space: nowrap;
}
.rc-view .itbl .lb {
    background: #F2F2F2 !important;
    color: #333333;
    width: 22%;
    font-weight: 600;
    text-transform: uppercase;
    font-size: 8pt;
    letter-spacing: 0.02em;
    white-space: nowrap;
    border-right: 0.25pt solid #CBD5E1;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
}
.rc-view .itbl .vl {
    font-weight: 700;
    width: 28%;
    color: #111111;
    white-space: nowrap;
}
.rc-view .slabel {
    font-size: 8.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #333333;
    margin-bottom: 1.5mm;
    margin-top: 3.5mm;
}
.rc-view .mtbl {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 3.5mm;
    font-size: 9pt;
    border: 0.75pt solid #111111;
    font-variant-numeric: tabular-nums;
    page-break-inside: avoid;
    break-inside: avoid;
}
.rc-view .mtbl th {
    background: #F2F2F2 !important;
    color: #111111 !important;
    padding: 1.8mm 2.5mm;
    border: 0.35pt solid #666666;
    border-bottom: 0.75pt solid #111111;
    font-size: 8.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    line-height: 1.25;
    white-space: nowrap;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
}
.rc-view .mtbl td {
    padding: 1.6mm 2.5mm;
    border: 0.25pt solid #CBD5E1;
    font-size: 9pt;
    color: #111111;
    font-weight: 500;
    line-height: 1.35;
}
.rc-view .mtbl tr.e { background: #ffffff; }
.rc-view .mtbl tr.o { background: #fafafa; }
.rc-view .mtbl tr.tot {
    background: #F2F2F2 !important;
    font-weight: 700;
    color: #111111;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
}
.rc-view .mtbl tr.tot td {
    border-top: 0.75pt solid #111111;
    border-bottom: 0.75pt solid #111111;
    color: #111111;
    font-weight: 700;
}
.rc-view .stbl {
    width: 100%;
    border-collapse: collapse;
    border: 0.75pt solid #111111;
    margin-bottom: 3.5mm;
    background: #ffffff;
    font-variant-numeric: tabular-nums;
    page-break-inside: avoid;
    break-inside: avoid;
}
.rc-view .stbl td {
    padding: 2mm 2.5mm;
    text-align: center;
    border-right: 0.35pt solid #666666;
    background: #ffffff;
    line-height: 1.2;
    color: #111111;
}
.rc-view .stbl td:last-child { border-right: none; }
.rc-view .sl {
    font-size: 8pt;
    font-weight: 700;
    color: #555555;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 1mm;
    white-space: nowrap;
}
.rc-view .sv {
    font-size: 14pt;
    font-weight: 800;
    color: #111111;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
}
.rc-view .sv-accent {
    color: #155E47 !important;
}
.rc-view .gtbl {
    width: 100%;
    border-collapse: collapse;
    font-size: 8pt;
    margin-bottom: 3.5mm;
    border: 0.5pt solid #666666;
    font-variant-numeric: tabular-nums;
    page-break-inside: avoid;
    break-inside: avoid;
}
.rc-view .gtbl th {
    background: #F2F2F2 !important;
    padding: 1.4mm 2mm;
    border: 0.25pt solid #94A3B8;
    text-align: center;
    font-weight: 700;
    color: #111111;
    font-size: 8pt;
    line-height: 1.2;
    white-space: nowrap;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
}
.rc-view .gtbl td {
    padding: 1.2mm 2mm;
    border: 0.25pt solid #94A3B8;
    text-align: center;
    color: #333333;
    font-weight: 600;
    background: #ffffff;
    line-height: 1.2;
}
.rc-view .sigs {
    width: 100%;
    table-layout: fixed;
    margin-top: 7mm;
    border-collapse: collapse;
    page-break-inside: avoid;
    break-inside: avoid;
}
.rc-view .sigs td {
    text-align: center;
    vertical-align: bottom;
    color: #111111;
    padding: 0 4mm;
}
.rc-view .sig-space {
    height: 15mm;
    margin-bottom: 1.5mm;
}
.rc-view .sigb {
    width: 45mm;
    margin: 0 auto;
    border-top: 0.5pt solid #111111;
    padding-top: 1.5mm;
    font-size: 9pt;
    font-weight: 700;
    color: #111111;
    line-height: 1.2;
}

.rc-view .num,
.rc-view .sv,
.rc-view .yr,
.rc-view .mtbl td:not(:nth-child(2)),
.rc-view .mtbl tr.tot td:not(:first-child),
.rc-view .gtbl td,
.rc-view .itbl .vl.num {
    font-family: var(--p-font-sans) !important;
    font-variant-numeric: tabular-nums;
}
@media print {
    @page { size: A4 portrait; margin: 8mm 10mm; }
    body, .rc-view {
        color: #111111 !important;
        background: #ffffff !important;
    }
    .rc-view .pg {
        color: #111111 !important;
        padding: 0 !important;
        max-width: 100% !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
    }
    .rc-view .hdr h1, .rc-view .tbar h2, .rc-view .sv { color: #111111 !important; }
    .rc-view .sv-accent { color: #155E47 !important; }
    .rc-view .lb, .rc-view .vl, .rc-view .sl, .rc-view .slabel, .rc-view .sigb { color: #111111 !important; }
    .rc-view .mtbl td, .rc-view .gtbl td { color: #111111 !important; }
    .rc-view .num,
    .rc-view .sv,
    .rc-view .yr,
    .rc-view .mtbl td:not(:nth-child(2)),
    .rc-view .mtbl tr.tot td:not(:first-child),
    .rc-view .gtbl td,
    .rc-view .itbl .vl.num {
        font-family: var(--p-font-sans) !important;
        font-variant-numeric: tabular-nums;
    }
    .rc-view .mtbl th, .rc-view .gtbl th, .rc-view .itbl .lb, .rc-view .mtbl tr.tot {
        background: #F2F2F2 !important;
        color: #111111 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
    }
    .rc-view .title-accent {
        background-color: #155E47 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
    }
    .rc-view .sigb { border-top-color: #111111 !important; }
}
@media screen and (max-width: 640px) {
    .rc-view .pg {
        padding: 4mm 3mm !important;
    }
}
`;

        const body = `<div class="pg">
<div class="hdr">
${schoolInfo?.logo_url ? `<img src="${escapeHtml(schoolInfo.logo_url)}" alt="Logo">` : ""}
<div class="hdr-info" style="${schoolInfo?.logo_url ? 'text-align:left;' : 'text-align:center;'}">
<h1>${schoolName}</h1>
${schoolHeaderMeta ? `<div class="ad">${schoolHeaderMeta}</div>` : ""}
</div>
</div>
<div class="double-rule"></div>
<div class="tbar"><h2>${isFinal ? "Final Academic Result" : "Academic Report Card"}</h2><div class="en">${en}</div><div class="yr">Academic Year: <span class="num">${escapeHtml(selectedAcademicYear)}</span></div><div class="title-accent"></div></div>
<table class="itbl"><tr><td class="lb">Student Name</td><td class="vl">${studentName}</td><td class="lb">Class</td><td class="vl">${cn}</td></tr>
<tr><td class="lb">Roll No.</td><td class="vl num">${studentRoll}</td><td class="lb">Section</td><td class="vl">${sn || "—"}</td></tr>
${posHtml}</table>
${marksHtml}${breakdownHtml}
<table class="stbl"><tr class="st"><td style="width:${hasOptional ? '20%' : '25%'}"><div class="sl">Total Marks</div><div class="sv">${r.totalMarks}/${r.totalFullMarks}</div></td>
<td style="width:${hasOptional ? '20%' : '25%'}"><div class="sl">Percentage</div><div class="sv">${r.percentage.toFixed(2)}%</div></td>
${hasOptional ? `<td style="width:20%"><div class="sl">Base GPA</div><div class="sv">${r.baseGpa.toFixed(2)}</div></td>` : ""}
<td style="width:${hasOptional ? '20%' : '25%'}"><div class="sl">${hasOptional ? "Final GPA" : "GPA"}</div><div class="sv sv-accent">${r.displayGpa.toFixed(2)}</div></td>
<td style="width:${hasOptional ? '20%' : '25%'}"><div class="sl">Grade</div><div class="sv">${r.grade}</div></td></tr></table>
${gradingHtml}
<table class="sigs"><tr>
<td><div class="sig-space"></div><div class="sigb">Class Teacher</div></td>
<td><div class="sig-space"></div><div class="sigb">Principal</div></td>
<td><div class="sig-space"></div><div class="sigb">Guardian</div></td>
</tr></table>
</div>`;

        return { css, body };
    };

    const handlePrint = (r: StudentRankedResult) => {
        const { css, body } = generateCardHtml(r);
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Report Card - ${escapeHtml(r.student.name)}</title>
<style>
@page{size:A4 portrait;margin:8mm 10mm}
${css}
body{-webkit-print-color-adjust:exact !important;print-color-adjust:exact !important;color-adjust:exact !important}
</style></head><body><div class="rc-view">${body}</div></body></html>`;

        printHtml(html);
    };

    const handlePrintAll = () => {
        const cn = escapeHtml(classes.find((c) => c.id === selectedClass)?.name || "");
        const sn = escapeHtml(selectedSection && selectedSection !== "all" ? sections.find((s) => s.id === selectedSection)?.name : "All Sections");
        const en = escapeHtml(isFinal ? "Final Result" : selectedExamObj?.name || "");

        const sorted = [...filteredResults].sort((a, b) => parseInt(a.student.roll) - parseInt(b.student.roll));

        const gradesList = ["A+", "A", "A-", "B", "C", "D", "F"];
        const gradeCounts: Record<string, number> = {};
        gradesList.forEach((g) => (gradeCounts[g] = 0));

        sorted.forEach((r) => {
            const g = r.grade;
            if (gradeCounts[g] !== undefined) gradeCounts[g]++;
        });

        const summaryHtml = `<div style="text-align:center;">
<div style="margin-top:20px;font-size:9pt;font-weight:700;color:#333333;text-transform:uppercase;margin-bottom:8px;letter-spacing:0.05em;">Grade Summary</div>
<table style="width:100%;max-width:700px;border:0.75pt solid #111111;border-collapse:collapse;margin:0 auto 20px auto;font-variant-numeric:tabular-nums;">
    <tr>
        <th style="background:#F2F2F2 !important;color:#111111 !important;padding:6px 8px;border:0.35pt solid #666666;font-size:8.5pt;text-align:center;font-weight:700;text-transform:uppercase;">Grade</th>
        ${gradesList.map((g) => `<th style="background:#F2F2F2 !important;color:#111111 !important;padding:6px 8px;border:0.35pt solid #666666;font-size:8.5pt;text-align:center;font-weight:700;">${g}</th>`).join("")}
        <th style="background:#F2F2F2 !important;color:#111111 !important;padding:6px 8px;border:0.35pt solid #666666;font-size:8.5pt;text-align:center;font-weight:700;text-transform:uppercase;">Total</th>
    </tr>
    <tr>
        <td style="background:#F2F2F2 !important;padding:6px 8px;border:0.25pt solid #CBD5E1;font-size:8.5pt;font-weight:700;text-align:center;color:#333333 !important;text-transform:uppercase;">Students</td>
        ${gradesList.map((g) => `<td style="padding:6px 8px;border:0.25pt solid #CBD5E1;font-size:9pt;font-weight:700;text-align:center;color:#111111 !important;">${gradeCounts[g]}</td>`).join("")}
        <td style="background:#F2F2F2 !important;padding:6px 8px;border:0.25pt solid #CBD5E1;font-size:9pt;font-weight:700;text-align:center;color:#111111 !important;">${sorted.length}</td>
    </tr>
</table>
</div>`;

        const rows = sorted.map((r, i) => {
            const secName = escapeHtml(sections.find((s) => s.id === r.student.section_id)?.name || "-");
            return `<tr class="${i % 2 === 0 ? "e" : "o"}">
                <td style="font-weight:600">${escapeHtml(r.student.roll)}</td>
                <td style="text-align:left !important;font-weight:600">${escapeHtml(r.student.name)}</td>
                ${(!selectedSection || selectedSection === "all") ? `<td>${secName}</td>` : ""}
                <td style="font-weight:700">${r.totalMarks}</td>
                <td style="font-weight:600">${r.displayGpa.toFixed(2)}</td>
                <td style="font-weight:700;${r.grade === "F" ? "color:#dc2626 !important" : ""}">${r.grade}</td>
                ${(showPosition || isFinal) ? `<td style="font-weight:600">${r.position ? getPositionSuffix(r.position) : "—"}</td>` : ""}
            </tr>`;
        }).join("");

        const schoolHeaderMeta = [
            schoolInfo?.address ? escapeHtml(schoolInfo.address) : "",
            schoolInfo?.phone ? `Phone: <span class="num">${escapeHtml(schoolInfo.phone)}</span>` : "",
            schoolInfo?.email ? `Email: ${escapeHtml(schoolInfo.email)}` : ""
        ].filter(Boolean).join(" &bull; ");

        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Result - ${cn} - ${en}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>
@page { size: A4 portrait; margin: 8mm 10mm; }
* { margin: 0; padding: 0; box-sizing: border-box; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
body {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    color: #111111;
    background: #ffffff;
    font-size: 9.5pt;
    line-height: 1.4;
}
.pg { max-width: 750px; margin: 0 auto; padding: 6mm 8mm; }
.hdr { display: flex; align-items: center; justify-content: center; gap: 14px; margin-bottom: 2mm; }
.hdr img { height: 60px; max-height: 60px; width: auto; max-width: 120px; object-fit: contain; flex-shrink: 0; }
.hdr-info { text-align: left; }
.hdr h1 { font-size: 16pt; font-weight: 700; color: #111111; text-transform: uppercase; margin: 0; line-height: 1.2; letter-spacing: 0.3px; }
.hdr .ad { font-size: 8.5pt; color: #333333; margin-top: 1mm; }
.hdr .ct { font-size: 8pt; color: #555555; margin-top: 0.5mm; }
.double-rule {
    position: relative;
    width: 100%;
    margin-top: 2.5mm;
    margin-bottom: 3.5mm;
    border-top: 1pt solid #111111;
}
.tbar { text-align: center; margin-top: 2mm; margin-bottom: 4mm; }
.tbar h2 { font-size: 13.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #111111; }
.tbar .en { font-size: 9.5pt; font-weight: 700; color: #155E47; margin-top: 1mm; }
.title-accent { width: 30mm; height: 1.2mm; background-color: #155E47; margin: 1.5mm auto 0 auto; border-radius: 0.5px; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
.info { font-size: 9pt; color: #555555; font-weight: 600; margin-bottom: 2mm; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; border: 0.75pt solid #111111; font-variant-numeric: tabular-nums; }
th { background: #F2F2F2 !important; color: #111111 !important; padding: 1.8mm 2.5mm; border: 0.35pt solid #666666; border-bottom: 0.75pt solid #111111; text-align: center; white-space: nowrap; font-weight: 700; text-transform: uppercase; font-size: 8.5pt; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
td { text-align: center; padding: 1.6mm 2.5mm; border: 0.25pt solid #CBD5E1; color: #111111; font-weight: 500; font-size: 9pt; }
table th:not(:nth-child(2)),
table td:not(:nth-child(2)),
.num {
    font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
    font-variant-numeric: tabular-nums;
}
tr.e { background: #ffffff !important; }
tr.o { background: #fafafa !important; }
@media print {
    body { color: #111111 !important; background: #ffffff !important; }
    th { background: #F2F2F2 !important; color: #111111 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    td { color: #111111 !important; }
    table th:not(:nth-child(2)),
    table td:not(:nth-child(2)),
    .num {
        font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-variant-numeric: tabular-nums;
    }
    .hdr h1, .tbar h2 { color: #111111 !important; }
    .title-accent { background-color: #155E47 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}
</style></head><body><div class="pg">
<div class="hdr">
${schoolInfo?.logo_url ? `<img src="${escapeHtml(schoolInfo.logo_url)}" alt="Logo">` : ""}
<div class="hdr-info" style="${schoolInfo?.logo_url ? 'text-align:left;' : 'text-align:center;'}">
<h1>${escapeHtml(schoolInfo?.name || "Academic Institution")}</h1>
${schoolHeaderMeta ? `<div class="ad">${schoolHeaderMeta}</div>` : ""}
</div>
</div>
<div class="double-rule"></div>
<div class="tbar"><h2>Result Sheet</h2><div class="en">${en} — ${cn}${sn ? " (" + sn + ")" : ""}</div><div class="en" style="font-size:8.5pt;font-weight:600;color:#555555;margin-top:2px">Active Academic Year: ${selectedAcademicYear}</div><div class="title-accent"></div></div>
<table>
<thead><tr>
<th style="width:50px">Roll</th><th style="text-align:left !important">Name</th>
${(!selectedSection || selectedSection === "all") ? "<th>Section</th>" : ""}
<th style="width:65px">Total Marks</th>
<th style="width:50px">GPA</th>
<th style="width:50px">Grade</th>
${(showPosition || isFinal) ? '<th style="width:55px">Position</th>' : ""}
</tr></thead>
<tbody>${rows}</tbody>
</table>
${summaryHtml}
<table class="sigs" style="width:100%;table-layout:fixed;margin-top:7mm;border-collapse:collapse;border:none;">
<tr>
<td style="text-align:center;vertical-align:bottom;color:#111111;padding:0 4mm;border:none;"><div style="height:16mm;"></div><div style="width:45mm;margin:0 auto;border-top:0.5pt solid #111111;padding-top:1.5mm;font-size:9pt;font-weight:700;color:#111111;">Prepared By</div></td>
<td style="text-align:center;vertical-align:bottom;color:#111111;padding:0 4mm;border:none;"><div style="height:16mm;"></div><div style="width:45mm;margin:0 auto;border-top:0.5pt solid #111111;padding-top:1.5mm;font-size:9pt;font-weight:700;color:#111111;">Checked By</div></td>
<td style="text-align:center;vertical-align:bottom;color:#111111;padding:0 4mm;border:none;"><div style="height:16mm;"></div><div style="width:45mm;margin:0 auto;border-top:0.5pt solid #111111;padding-top:1.5mm;font-size:9pt;font-weight:700;color:#111111;">Principal</div></td>
</tr>
</table>
</div></body></html>`;

        printHtml(html);
    };

    const handlePrintAllCards = () => {
        const sorted = [...filteredResults].sort((a, b) => parseInt(a.student.roll) - parseInt(b.student.roll));
        if (sorted.length === 0) return;

        const { css } = generateCardHtml(sorted[0]);
        const pages = sorted.map((r) => generateCardHtml(r).body).join("");

        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Report Cards</title>
<style>
@page{size:A4 portrait;margin:8mm 10mm}
@media print{.pg{page-break-after:always;break-after:page;}.pg:last-child{page-break-after:auto;break-after:auto;}}
${css}
body{-webkit-print-color-adjust:exact !important;print-color-adjust:exact !important;color-adjust:exact !important}
</style></head><body><div class="rc-view">${pages}</div></body></html>`;

        printHtml(html);
    };

    const handleDownloadCSV = () => {
        const cn = classes.find((c) => c.id === selectedClass)?.name || "Class";
        const en = isFinal ? "Final_Result" : selectedExamObj?.name?.replace(/\s+/g, "_") || "Exam";
        const hasSection = !selectedSection || selectedSection === "all";
        const header = ["Roll", "Name", ...(hasSection ? ["Section"] : []), "Total", "Full", "Percentage", "GPA", "Grade", ...(showPosition || isFinal ? ["Position"] : [])].join(",");
        const rows = results.map((r) => [
            r.student.roll,
            `"${r.student.name}"`,
            ...(hasSection ? [sections.find((s) => s.id === r.student.section_id)?.name || "-"] : []),
            r.totalMarks,
            r.totalFullMarks,
            r.percentage.toFixed(2),
            r.displayGpa.toFixed(2),
            r.grade,
            ...(showPosition || isFinal ? [r.position || "-"] : []),
        ].join(","));
        const csv = [header, ...rows].join("\n");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${cn}_${en}_Result.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="space-y-6">
            <PageHeader
                icon={ChartBar}
                title="Results & Tabulation"
                subtitle="Compute, view, analyze, and publish exam and final results."
                actions={
                    <Button asChild variant="outline" size="sm" className="gap-1.5 font-semibold text-xs rounded-md shadow-xs">
                        <Link href="/results/publish">
                            <Megaphone size={14} className="text-primary" /> Publish / Manage Visibility
                        </Link>
                    </Button>
                }
            />

            <div className="bg-card rounded-lg border border-border shadow-xs p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                        <Label className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-bold">Class</Label>
                        <Select value={selectedClass} onValueChange={(v) => { setSelectedClass(v); setGenerated(false); setResults([]); }}>
                            <SelectTrigger className="w-full bg-background border-border text-xs sm:text-sm font-medium">
                                <SelectValue placeholder="Select Class" />
                            </SelectTrigger>
                            <SelectContent>
                                {classes.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-bold">Section</Label>
                        <Select value={selectedSection} onValueChange={(v) => { setSelectedSection(v); setGenerated(false); setResults([]); }}>
                            <SelectTrigger className="w-full bg-background border-border text-xs sm:text-sm font-medium">
                                <SelectValue placeholder="All Sections" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Sections</SelectItem>
                                {sections.map((s) => (
                                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <Label className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-bold">Exam / Term</Label>
                            {selectedExamObj && (
                                <span className={`text-[10px] font-medium ${selectedExamObj.is_published ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                                    {selectedExamObj.is_published ? "Published" : "Draft"}
                                </span>
                            )}
                        </div>
                        <Select value={selectedExam} onValueChange={(v) => { setSelectedExam(v); setGenerated(false); setResults([]); }}>
                            <SelectTrigger className="w-full bg-background border-border text-xs sm:text-sm font-medium">
                                <SelectValue placeholder="Select Exam" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={FINAL_RESULT_ID}>Final Result</SelectItem>
                                {exams.map((e) => (
                                    <SelectItem key={e.id} value={e.id}>
                                        {e.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-bold">Academic Year</Label>
                        <Select value={selectedAcademicYear} onValueChange={(v) => { setSelectedAcademicYear(v); setGenerated(false); setResults([]); }}>
                            <SelectTrigger className="w-full bg-background border-border text-xs sm:text-sm font-medium">
                                <SelectValue placeholder="Select Year" />
                            </SelectTrigger>
                            <SelectContent>
                                {academicYearOptions.map((y) => (
                                    <SelectItem key={y} value={y}>{y}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="mt-4 pt-4 border-t border-border/60 flex items-center justify-between flex-wrap gap-3">
                    <p className="text-xs text-muted-foreground">
                        Select class and examination term to compute tabulation sheet and GPA.
                    </p>
                    <Button
                        onClick={handleGenerate}
                        disabled={!selectedClass || !selectedExam || processing}
                        className="gap-2 font-semibold shadow-xs w-full sm:w-auto"
                    >
                        <Sparkles size={16} strokeWidth={2} />
                        {processing ? "Computing Results..." : "Compute Results"}
                    </Button>
                </div>
            </div>

            {isFinal && (
                <Card className="border border-border/60 bg-muted/30 shadow-none rounded-lg">
                    <CardContent className="py-3 px-4">
                        <p className="text-xs text-muted-foreground font-medium">
                            <strong className="text-foreground">Annual Combined Result Weighting:</strong> 1st Semester (25%) + 2nd Semester (25%) + 3rd Semester (50%)
                        </p>
                    </CardContent>
                </Card>
            )}

            {gradingRules.length === 0 && (
                <Card className="border border-destructive/20 bg-destructive/5 shadow-none rounded-lg">
                    <CardContent className="flex items-center gap-3 py-3 px-4">
                        <WarningCircle size={18} strokeWidth={1.75} className="text-destructive" />
                        <p className="text-xs text-destructive font-medium">
                            No grading rules configured. Go to Exams &gt; Grading System to seed defaults.
                        </p>
                    </CardContent>
                </Card>
            )}

            {!generated && (
                <div className="rounded-lg border border-dashed border-border p-10 text-center bg-card/50">
                    <div className="h-10 w-10 rounded-md bg-muted text-foreground border border-border flex items-center justify-center mb-3 mx-auto">
                        <ChartBar size={20} strokeWidth={1.8} />
                    </div>
                    <h3 className="font-semibold text-base text-foreground mb-1">Generate Results</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                        Choose a class, section, exam, and academic year to compute tabulated marks and report cards.
                    </p>
                </div>
            )}

            {generated && results.length > 0 && (
                <Card className="bg-card rounded-lg border border-border shadow-xs overflow-hidden">
                    <CardHeader className="py-3 px-3 sm:px-4 border-b border-border">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 w-full">
                            <Input
                                placeholder="Search student or roll..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full sm:w-[220px] h-8 rounded-md bg-background border-border text-xs"
                            />
                            <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                                <Button variant="outline" size="sm" className="h-8 rounded-md text-[11px] sm:text-xs font-medium shadow-xs px-2 sm:px-3 justify-center" onClick={handleDownloadCSV}>
                                    <DownloadSimple size={13} className="mr-1 sm:mr-1.5 shrink-0" />
                                    <span><span className="hidden sm:inline">Export </span>CSV</span>
                                </Button>
                                <Button variant="outline" size="sm" className="h-8 rounded-md text-[11px] sm:text-xs font-medium shadow-xs px-2 sm:px-3 justify-center" onClick={handlePrintAll}>
                                    <Printer size={13} className="mr-1 sm:mr-1.5 shrink-0" />
                                    <span>Tabulation<span className="hidden sm:inline"> Sheet</span></span>
                                </Button>
                                <Button variant="outline" size="sm" className="h-8 rounded-md text-[11px] sm:text-xs font-medium shadow-xs px-2 sm:px-3 justify-center" onClick={handlePrintAllCards}>
                                    <Printer size={13} className="mr-1 sm:mr-1.5 shrink-0" />
                                    <span><span className="hidden sm:inline">Marksheet </span>Cards</span>
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0 overflow-x-auto">
                        <Table containerClassName="border-0 rounded-none bg-transparent">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-16 whitespace-nowrap">Roll</TableHead>
                                    <TableHead className="whitespace-nowrap">Student Name</TableHead>
                                    {(!selectedSection || selectedSection === "all") && (
                                        <TableHead className="whitespace-nowrap hidden sm:table-cell">Section</TableHead>
                                    )}
                                    <TableHead className="text-center whitespace-nowrap">Total Marks</TableHead>
                                    <TableHead className="text-center whitespace-nowrap">Percentage</TableHead>
                                    <TableHead className="text-center whitespace-nowrap">GPA</TableHead>
                                    <TableHead className="text-center whitespace-nowrap">Grade</TableHead>
                                    {(showPosition || isFinal) && (
                                        <TableHead className="text-center whitespace-nowrap hidden md:table-cell">Position</TableHead>
                                    )}
                                    <TableHead className="text-center whitespace-nowrap">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredResults.map((r) => {
                                    const style = getGradeBadgeStyle(r.grade);
                                    return (
                                        <TableRow key={r.student.id} className="hover:bg-muted/30 transition-colors border-b border-border/40">
                                            <TableCell className="font-mono font-medium">{r.student.roll}</TableCell>
                                            <TableCell className="font-medium whitespace-nowrap">{r.student.name}</TableCell>
                                            {(!selectedSection || selectedSection === "all") && (
                                                <TableCell className="text-muted-foreground hidden sm:table-cell">
                                                    {sections.find((s) => s.id === r.student.section_id)?.name || "—"}
                                                </TableCell>
                                            )}
                                            <TableCell className="text-center whitespace-nowrap font-medium">
                                                {r.totalMarks} / {r.totalFullMarks}
                                            </TableCell>
                                            <TableCell className="text-center font-mono whitespace-nowrap">{r.percentage.toFixed(2)}%</TableCell>
                                            <TableCell className="text-center font-mono font-semibold">{r.displayGpa.toFixed(2)}</TableCell>
                                            <TableCell className="text-center">
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold border border-transparent ${style.bg} ${style.text} ${style.border}`}>
                                                    {r.grade}
                                                </span>
                                            </TableCell>
                                            {(showPosition || isFinal) && (
                                                <TableCell className="text-center font-semibold hidden md:table-cell">
                                                    {r.position ? getPositionSuffix(r.position) : "—"}
                                                </TableCell>
                                            )}
                                            <TableCell className="text-center">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="rounded-md hover:bg-muted font-medium text-xs h-8"
                                                    onClick={() => setReportStudent(r)}
                                                >
                                                    <Eye size={14} strokeWidth={1.5} className="mr-1.5 hidden sm:inline" />
                                                    View
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {/* Report Card Preview Dialog */}
            <Dialog open={!!reportStudent} onOpenChange={(o) => (!o ? setReportStudent(null) : null)}>
                <DialogContent
                    className="w-full max-h-[95vh] overflow-y-auto p-0 bg-card outline-none rounded-lg border border-border shadow-lg [&::-webkit-scrollbar]:hidden [&>button]:hidden"
                    style={{ msOverflowStyle: "none", scrollbarWidth: "none", maxWidth: "780px", width: "100%" }}
                >
                    <div className="flex justify-between items-center px-4 sm:px-6 py-3 sm:py-4 sticky top-0 bg-card z-10 border-b border-border">
                        <DialogTitle className="text-sm sm:text-base font-bold text-foreground">Report Card Preview</DialogTitle>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-8 rounded-md font-semibold text-xs shadow-xs"
                                onClick={() => reportStudent && handlePrint(reportStudent)}
                            >
                                <Printer size={15} strokeWidth={1.5} className="mr-1.5" />
                                Print
                            </Button>
                            <DialogClose asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-md shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted">
                                    <X size={16} strokeWidth={1.8} />
                                </Button>
                            </DialogClose>
                        </div>
                    </div>
                    {reportStudent && (() => {
                        const { css, body } = generateCardHtml(reportStudent);
                        return (
                            <div className="w-full overflow-x-auto p-2 sm:p-4">
                                <div
                                    className="rc-view min-w-[540px] sm:min-w-0"
                                    dangerouslySetInnerHTML={{ __html: `<style>${css}</style>${body}` }}
                                />
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
