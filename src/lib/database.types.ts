export type Database = {
    public: {
        Tables: {
            school_info: {
                Row: {
                    id: string;
                    name: string;
                    address: string;
                    phone: string;
                    email: string;
                    logo_url: string;
                    principal_name: string;
                    established_year: string;
                    eiin?: string;
                    school_code?: string;
                    website?: string;
                    admission_url?: string | null;
                    government_text?: string;
                    current_academic_year: string;
                    last_promotion_year: string;
                    detailed_marks: boolean;
                    gender_split_class_id: string | null;
                    paper_checking_rate?: number | null;
                    exam_duty_rate?: number | null;
                    guest_invigilators?: unknown[] | null;
                    include_oral_in_bill?: boolean | null;
                    oral_subject_names?: string[] | null;
                    board_evaluation_mode?: "normal" | "board_standard" | null;
                    board_evaluation_classes?: string[] | null;
                    board_evaluation_exam_scope?: "all" | "specific" | null;
                    board_evaluation_exam_ids?: string[] | null;
                    board_subject_pairs?: unknown[] | null;
                    semester_weights?: Record<string, number> | null;
                    site_theme?: string | null;
                    site_font?: string | null;
                    site_display_font?: string | null;
                    homepage_content?: Record<string, unknown> | null;
                    created_at?: string;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    name?: string;
                    address?: string;
                    phone?: string;
                    email?: string;
                    logo_url?: string;
                    principal_name?: string;
                    established_year?: string;
                    eiin?: string | null;
                    school_code?: string | null;
                    website?: string | null;
                    admission_url?: string | null;
                    government_text?: string | null;
                    current_academic_year?: string;
                    last_promotion_year?: string;
                    detailed_marks?: boolean;
                    gender_split_class_id?: string | null;
                    paper_checking_rate?: number | null;
                    exam_duty_rate?: number | null;
                    guest_invigilators?: unknown[] | null;
                    include_oral_in_bill?: boolean | null;
                    oral_subject_names?: string[] | null;
                    board_evaluation_mode?: "normal" | "board_standard" | null;
                    board_evaluation_classes?: string[] | null;
                    board_evaluation_exam_scope?: "all" | "specific" | null;
                    board_evaluation_exam_ids?: string[] | null;
                    board_subject_pairs?: unknown[] | null;
                    semester_weights?: Record<string, number> | null;
                    site_theme?: string | null;
                    site_font?: string | null;
                    site_display_font?: string | null;
                    homepage_content?: Record<string, unknown> | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    name?: string;
                    address?: string;
                    phone?: string;
                    email?: string;
                    logo_url?: string;
                    principal_name?: string;
                    established_year?: string;
                    eiin?: string | null;
                    school_code?: string | null;
                    website?: string | null;
                    admission_url?: string | null;
                    government_text?: string | null;
                    current_academic_year?: string;
                    last_promotion_year?: string;
                    detailed_marks?: boolean;
                    gender_split_class_id?: string | null;
                    paper_checking_rate?: number | null;
                    exam_duty_rate?: number | null;
                    guest_invigilators?: unknown[] | null;
                    include_oral_in_bill?: boolean | null;
                    oral_subject_names?: string[] | null;
                    board_evaluation_mode?: "normal" | "board_standard" | null;
                    board_evaluation_classes?: string[] | null;
                    board_evaluation_exam_scope?: "all" | "specific" | null;
                    board_evaluation_exam_ids?: string[] | null;
                    board_subject_pairs?: unknown[] | null;
                    semester_weights?: Record<string, number> | null;
                    site_theme?: string | null;
                    site_font?: string | null;
                    site_display_font?: string | null;
                    homepage_content?: Record<string, unknown> | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [];
            };
            classes: {
                Row: {
                    id: string;
                    name: string;
                    numeric_value: number | null;
                    paper_checking_rate?: number | null;
                    paper_recheck_rate?: number | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    name: string;
                    numeric_value?: number | null;
                    paper_checking_rate?: number | null;
                    paper_recheck_rate?: number | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    name?: string;
                    numeric_value?: number | null;
                    paper_checking_rate?: number | null;
                    paper_recheck_rate?: number | null;
                    created_at?: string;
                };
                Relationships: [];
            };
            sections: {
                Row: {
                    id: string;
                    class_id: string;
                    name: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    class_id: string;
                    name: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    class_id?: string;
                    name?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sections_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    }
                ];
            };
            subjects: {
                Row: {
                    id: string;
                    class_id: string;
                    name: string;
                    full_marks: number;
                    pass_marks: number;
                    has_theory: boolean;
                    has_mcq: boolean;
                    has_practical: boolean;
                    theory_marks: number;
                    mcq_marks: number;
                    practical_marks: number;
                    is_optional: boolean;
                    group_name: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    class_id: string;
                    name: string;
                    full_marks?: number;
                    pass_marks?: number;
                    has_theory?: boolean;
                    has_mcq?: boolean;
                    has_practical?: boolean;
                    theory_marks?: number;
                    mcq_marks?: number;
                    practical_marks?: number;
                    is_optional?: boolean;
                    group_name?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    class_id?: string;
                    name?: string;
                    full_marks?: number;
                    pass_marks?: number;
                    has_theory?: boolean;
                    has_mcq?: boolean;
                    has_practical?: boolean;
                    theory_marks?: number;
                    mcq_marks?: number;
                    practical_marks?: number;
                    is_optional?: boolean;
                    group_name?: string | null;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "subjects_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    }
                ];
            };
            students: {
                Row: {
                    id: string;
                    student_id: string | null;
                    class_id: string;
                    section_id: string;
                    roll: string;
                    name: string;
                    gender: string;
                    father_name: string;
                    mother_name: string;
                    date_of_birth: string;
                    phone: string;
                    guardian_email?: string | null;
                    portal_token_version?: number | null;
                    address: string;
                    blood_group: string;
                    group_name: string | null;
                    photo_url?: string | null;
                    residence_type?: string | null;
                    uses_transport?: boolean | null;
                    transport_route?: string | null;
                    pickup_point?: string | null;
                    vehicle_no?: string | null;
                    dormitory_info?: string | null;
                    student_name_bangla?: string | null;
                    birth_certificate_no?: string | null;
                    religion?: string | null;
                    nationality?: string | null;
                    father_nid?: string | null;
                    mother_nid?: string | null;
                    permanent_address?: string | null;
                    academic_year?: string | null;
                    programme?: string | null;
                    shift?: string | null;
                    admission_date?: string | null;
                    previous_institution?: string | null;
                    secondary_guardian_name?: string | null;
                    secondary_guardian_relation?: string | null;
                    secondary_guardian_phone?: string | null;
                    quotas?: string[] | null;
                    other_quota_name?: string | null;
                    birth_certificate_path?: string | null;
                    other_document_path?: string | null;
                    notes?: string | null;
                    status?: string | null;
                    fees_start_month?: number | null;
                    enrolled_in_academic?: boolean | null;
                    biometric_user_id?: string | null;
                    advance_balance?: number;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    student_id?: string | null;
                    class_id: string;
                    section_id: string;
                    roll: string;
                    name: string;
                    gender?: string;
                    father_name?: string;
                    mother_name?: string;
                    date_of_birth?: string;
                    phone?: string;
                    guardian_email?: string | null;
                    portal_token_version?: number | null;
                    address?: string;
                    blood_group?: string;
                    group_name?: string | null;
                    photo_url?: string | null;
                    residence_type?: string | null;
                    uses_transport?: boolean | null;
                    transport_route?: string | null;
                    pickup_point?: string | null;
                    vehicle_no?: string | null;
                    dormitory_info?: string | null;
                    student_name_bangla?: string | null;
                    birth_certificate_no?: string | null;
                    religion?: string | null;
                    nationality?: string | null;
                    father_nid?: string | null;
                    mother_nid?: string | null;
                    permanent_address?: string | null;
                    academic_year?: string | null;
                    programme?: string | null;
                    shift?: string | null;
                    admission_date?: string | null;
                    previous_institution?: string | null;
                    secondary_guardian_name?: string | null;
                    secondary_guardian_relation?: string | null;
                    secondary_guardian_phone?: string | null;
                    quotas?: string[] | null;
                    other_quota_name?: string | null;
                    birth_certificate_path?: string | null;
                    other_document_path?: string | null;
                    notes?: string | null;
                    status?: string | null;
                    fees_start_month?: number | null;
                    enrolled_in_academic?: boolean | null;
                    biometric_user_id?: string | null;
                    advance_balance?: number;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    student_id?: string | null;
                    class_id?: string;
                    section_id?: string;
                    roll?: string;
                    name?: string;
                    gender?: string;
                    father_name?: string;
                    mother_name?: string;
                    date_of_birth?: string;
                    phone?: string;
                    guardian_email?: string | null;
                    portal_token_version?: number | null;
                    address?: string;
                    blood_group?: string;
                    group_name?: string | null;
                    photo_url?: string | null;
                    residence_type?: string | null;
                    uses_transport?: boolean | null;
                    transport_route?: string | null;
                    pickup_point?: string | null;
                    vehicle_no?: string | null;
                    dormitory_info?: string | null;
                    student_name_bangla?: string | null;
                    birth_certificate_no?: string | null;
                    religion?: string | null;
                    nationality?: string | null;
                    father_nid?: string | null;
                    mother_nid?: string | null;
                    permanent_address?: string | null;
                    academic_year?: string | null;
                    programme?: string | null;
                    shift?: string | null;
                    admission_date?: string | null;
                    previous_institution?: string | null;
                    secondary_guardian_name?: string | null;
                    secondary_guardian_relation?: string | null;
                    secondary_guardian_phone?: string | null;
                    quotas?: string[] | null;
                    other_quota_name?: string | null;
                    birth_certificate_path?: string | null;
                    other_document_path?: string | null;
                    notes?: string | null;
                    status?: string | null;
                    fees_start_month?: number | null;
                    enrolled_in_academic?: boolean | null;
                    biometric_user_id?: string | null;
                    advance_balance?: number;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "students_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "students_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    }
                ];
            };
            exams: {
                Row: {
                    id: string;
                    name: string;
                    exam_type: string;
                    term: number | null;
                    is_published?: boolean;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    name: string;
                    exam_type: string;
                    term?: number | null;
                    is_published?: boolean;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    name?: string;
                    exam_type?: string;
                    term?: number | null;
                    is_published?: boolean;
                    created_at?: string;
                };
                Relationships: [];
            };
            grading_rules: {
                Row: {
                    id: string;
                    marks_category: number;
                    min_marks: number;
                    max_marks: number;
                    grade: string;
                    grade_point: number;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    marks_category?: number;
                    min_marks: number;
                    max_marks: number;
                    grade: string;
                    grade_point: number;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    marks_category?: number;
                    min_marks?: number;
                    max_marks?: number;
                    grade?: string;
                    grade_point?: number;
                    created_at?: string;
                };
                Relationships: [];
            };
            exam_subject_config: {
                Row: {
                    id: string;
                    exam_id: string;
                    subject_id: string;
                    full_marks: number;
                    pass_marks?: number | null;
                    has_theory?: boolean | null;
                    has_mcq?: boolean | null;
                    has_practical?: boolean | null;
                    theory_marks?: number | null;
                    mcq_marks?: number | null;
                    practical_marks?: number | null;
                    weight_percent: number;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    exam_id: string;
                    subject_id: string;
                    full_marks?: number;
                    pass_marks?: number | null;
                    has_theory?: boolean;
                    has_mcq?: boolean;
                    has_practical?: boolean;
                    theory_marks?: number;
                    mcq_marks?: number;
                    practical_marks?: number;
                    weight_percent?: number;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    exam_id?: string;
                    subject_id?: string;
                    full_marks?: number;
                    pass_marks?: number | null;
                    has_theory?: boolean;
                    has_mcq?: boolean;
                    has_practical?: boolean;
                    theory_marks?: number;
                    mcq_marks?: number;
                    practical_marks?: number;
                    weight_percent?: number;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "exam_subject_config_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_subject_config_subject_id_fkey";
                        columns: ["subject_id"];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: ["id"];
                    }
                ];
            };
            marks: {
                Row: {
                    id: string;
                    student_id: string;
                    subject_id: string;
                    exam_id: string;
                    academic_year: string;
                    theory: number | null;
                    mcq: number | null;
                    practical: number | null;
                    total: number;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    student_id: string;
                    subject_id: string;
                    exam_id: string;
                    academic_year?: string;
                    theory?: number | null;
                    mcq?: number | null;
                    practical?: number | null;
                    total?: number;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    student_id?: string;
                    subject_id?: string;
                    exam_id?: string;
                    academic_year?: string;
                    theory?: number | null;
                    mcq?: number | null;
                    practical?: number | null;
                    total?: number;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "marks_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "marks_subject_id_fkey";
                        columns: ["subject_id"];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "marks_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    }
                ];
            };
            results: {
                Row: {
                    id: string;
                    student_id: string;
                    exam_id: string;
                    academic_year: string;
                    total_marks: number;
                    total_full_marks: number;
                    percentage: number;
                    gpa: number;
                    grade: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    student_id: string;
                    exam_id: string;
                    academic_year?: string;
                    total_marks?: number;
                    total_full_marks?: number;
                    percentage?: number;
                    gpa?: number;
                    grade?: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    student_id?: string;
                    exam_id?: string;
                    academic_year?: string;
                    total_marks?: number;
                    total_full_marks?: number;
                    percentage?: number;
                    gpa?: number;
                    grade?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "results_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "results_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    }
                ];
            };
            final_results: {
                Row: {
                    id: string;
                    student_id: string;
                    class_id: string;
                    academic_year: string;
                    total_marks: number;
                    total_full_marks: number;
                    percentage: number;
                    gpa: number;
                    grade: string;
                    position: number | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    student_id: string;
                    class_id: string;
                    academic_year?: string;
                    total_marks?: number;
                    total_full_marks?: number;
                    percentage?: number;
                    gpa?: number;
                    grade?: string;
                    position?: number | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    student_id?: string;
                    class_id?: string;
                    academic_year?: string;
                    total_marks?: number;
                    total_full_marks?: number;
                    percentage?: number;
                    gpa?: number;
                    grade?: string;
                    position?: number | null;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "final_results_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "final_results_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    }
                ];
            };
            final_result_details: {
                Row: {
                    id: string;
                    final_result_id: string;
                    term: number;
                    weight_percent: number | null;
                    marks_obtained: number | null;
                    full_marks: number | null;
                    percentage: number;
                    gpa: number;
                    grade: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    final_result_id: string;
                    term: number;
                    weight_percent?: number | null;
                    marks_obtained?: number | null;
                    full_marks?: number | null;
                    percentage?: number;
                    gpa?: number;
                    grade?: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    final_result_id?: string;
                    term?: number;
                    weight_percent?: number | null;
                    marks_obtained?: number | null;
                    full_marks?: number | null;
                    percentage?: number;
                    gpa?: number;
                    grade?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "final_result_details_final_result_id_fkey";
                        columns: ["final_result_id"];
                        isOneToOne: false;
                        referencedRelation: "final_results";
                        referencedColumns: ["id"];
                    }
                ];
            };
            sheet_configs: {
                Row: {
                    id: string;
                    type: string;
                    class_id: string;
                    section_id: string;
                    subject_id: string | null;
                    exam_id: string | null;
                    sheet_id: string;
                    sheet_range: string;
                    created_at: string;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    type: string;
                    class_id: string;
                    section_id: string;
                    subject_id?: string | null;
                    exam_id?: string | null;
                    sheet_id: string;
                    sheet_range: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    type?: string;
                    class_id?: string;
                    section_id?: string;
                    subject_id?: string | null;
                    exam_id?: string | null;
                    sheet_id?: string;
                    sheet_range?: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sheet_configs_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "sheet_configs_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "sheet_configs_subject_id_fkey";
                        columns: ["subject_id"];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "sheet_configs_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    }
                ];
            };
            attendance_records: {
                Row: {
                    id: string;
                    student_id: string;
                    class_id: string;
                    section_id: string;
                    att_date: string;
                    status: string;
                    source: string | null;
                    created_at: string;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    student_id: string;
                    class_id: string;
                    section_id: string;
                    att_date: string;
                    status: string;
                    source?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    student_id?: string;
                    class_id?: string;
                    section_id?: string;
                    att_date?: string;
                    status?: string;
                    source?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "attendance_records_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "attendance_records_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "attendance_records_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    }
                ];
            };
        teachers: {
                Row: {
                    id: string;
                    name: string;
                    phone: string;
                    email: string;
                    subject_specialty: string;
                    designation: string;
                    address?: string | null;
                    proxy_count: number;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    name: string;
                    phone?: string;
                    email?: string;
                    subject_specialty?: string;
                    designation?: string;
                    address?: string | null;
                    proxy_count?: number;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    name?: string;
                    phone?: string;
                    email?: string;
                    subject_specialty?: string;
                    designation?: string;
                    address?: string | null;
                    proxy_count?: number;
                    created_at?: string;
                };
                Relationships: [];
            };
            staffs: {
                Row: {
                    id: string;
                    name: string;
                    phone: string;
                    email: string;
                    designation: string;
                    address?: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    name: string;
                    phone?: string;
                    email?: string;
                    designation?: string;
                    address?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    name?: string;
                    phone?: string;
                    email?: string;
                    designation?: string;
                    address?: string | null;
                    created_at?: string;
                };
                Relationships: [];
            };
            rooms: {
                Row: {
                    id: string;
                    name: string;
                    capacity: number;
                    room_type: string;
                    tables_count: number | null;
                    seats_per_table: number | null;
                    columns_count?: number | null;
                    door_position?: string | null;
                    order_index: number | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    name: string;
                    capacity?: number;
                    room_type?: string;
                    tables_count?: number | null;
                    seats_per_table?: number | null;
                    columns_count?: number | null;
                    door_position?: string | null;
                    order_index?: number | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    name?: string;
                    capacity?: number;
                    room_type?: string;
                    tables_count?: number | null;
                    seats_per_table?: number | null;
                    columns_count?: number | null;
                    door_position?: string | null;
                    order_index?: number | null;
                    created_at?: string;
                };
                Relationships: [];
            };
            class_routines: {
                Row: {
                    id: string;
                    class_id: string;
                    section_id: string;
                    subject_id: string;
                    teacher_id: string;
                    room_id: string | null;
                    day_of_week: number;
                    start_time: string;
                    end_time: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    class_id: string;
                    section_id: string;
                    subject_id: string;
                    teacher_id: string;
                    room_id?: string | null;
                    day_of_week: number;
                    start_time: string;
                    end_time: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    class_id?: string;
                    section_id?: string;
                    subject_id?: string;
                    teacher_id?: string;
                    room_id?: string | null;
                    day_of_week?: number;
                    start_time?: string;
                    end_time?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "class_routines_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "class_routines_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "class_routines_subject_id_fkey";
                        columns: ["subject_id"];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "class_routines_teacher_id_fkey";
                        columns: ["teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "class_routines_room_id_fkey";
                        columns: ["room_id"];
                        isOneToOne: false;
                        referencedRelation: "rooms";
                        referencedColumns: ["id"];
                    }
                ];
            };
            class_teacher_assignments: {
                Row: {
                    id: string;
                    user_id: string;
                    class_id: string;
                    section_id: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    user_id: string;
                    class_id: string;
                    section_id: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    user_id?: string;
                    class_id?: string;
                    section_id?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "class_teacher_assignments_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "class_teacher_assignments_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    }
                ];
            };
            exam_schedules: {
                Row: {
                    id: string;
                    exam_id: string;
                    class_id: string;
                    subject_id: string;
                    exam_date: string;
                    start_time: string;
                    end_time: string;
                    room_id: string | null;
                    invigilator_id: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    exam_id: string;
                    class_id: string;
                    subject_id: string;
                    exam_date: string;
                    start_time: string;
                    end_time: string;
                    room_id?: string | null;
                    invigilator_id?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    exam_id?: string;
                    class_id?: string;
                    subject_id?: string;
                    exam_date?: string;
                    start_time?: string;
                    end_time?: string;
                    room_id?: string | null;
                    invigilator_id?: string | null;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "exam_schedules_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_schedules_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_schedules_subject_id_fkey";
                        columns: ["subject_id"];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_schedules_room_id_fkey";
                        columns: ["room_id"];
                        isOneToOne: false;
                        referencedRelation: "rooms";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_schedules_invigilator_id_fkey";
                        columns: ["invigilator_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            exam_routine_configs: {
                Row: {
                    id: string;
                    exam_id: string;
                    shifts: unknown;
                    dates: unknown;
                    instructions: unknown;
                    temp_teachers?: unknown;
                    selected_shift_id: string | null;
                    created_at: string;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    exam_id: string;
                    shifts?: unknown;
                    dates?: unknown;
                    instructions?: unknown;
                    temp_teachers?: unknown;
                    selected_shift_id?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    exam_id?: string;
                    shifts?: unknown;
                    dates?: unknown;
                    instructions?: unknown;
                    temp_teachers?: unknown;
                    selected_shift_id?: string | null;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "exam_routine_configs_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: true;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    }
                ];
            };
            exam_seat_plans: {
                Row: {
                    id: string;
                    exam_id: string;
                    start_time: string;
                    end_time: string;
                    class_id: string;
                    section_id: string;
                    room_id: string;
                    allocated_students: number;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    exam_id: string;
                    start_time: string;
                    end_time: string;
                    class_id: string;
                    section_id: string;
                    room_id: string;
                    allocated_students: number;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    exam_id?: string;
                    start_time?: string;
                    end_time?: string;
                    class_id?: string;
                    section_id?: string;
                    room_id?: string;
                    allocated_students?: number;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "exam_seat_plans_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_seat_plans_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_seat_plans_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_seat_plans_room_id_fkey";
                        columns: ["room_id"];
                        isOneToOne: false;
                        referencedRelation: "rooms";
                        referencedColumns: ["id"];
                    }
                ];
            };
            exam_duties: {
                Row: {
                    id: string;
                    exam_id: string | null;
                    room_id: string;
                    teacher_id: string;
                    exam_date: string;
                    start_time: string;
                    end_time: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    exam_id?: string | null;
                    room_id: string;
                    teacher_id: string;
                    exam_date: string;
                    start_time: string;
                    end_time: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    exam_id?: string | null;
                    room_id?: string;
                    teacher_id?: string;
                    exam_date?: string;
                    start_time?: string;
                    end_time?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "exam_duties_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_duties_room_id_fkey";
                        columns: ["room_id"];
                        isOneToOne: false;
                        referencedRelation: "rooms";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_duties_teacher_id_fkey";
                        columns: ["teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            exam_paper_distributions: {
                Row: {
                    id: string;
                    exam_id: string;
                    class_id: string;
                    section_id: string | null;
                    subject_id: string;
                    teacher_id: string;
                    recheck_teacher_id?: string | null;
                    total_copies: number;
                    date_given: string;
                    date_returned: string | null;
                    date_received_from_hall: string | null;
                    date_recheck_given?: string | null;
                    date_recheck_returned?: string | null;
                    recheck_status?: string | null;
                    status: string;
                    notes: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    exam_id: string;
                    class_id: string;
                    section_id?: string | null;
                    subject_id: string;
                    teacher_id: string;
                    recheck_teacher_id?: string | null;
                    total_copies: number;
                    date_given: string;
                    date_returned?: string | null;
                    date_received_from_hall?: string | null;
                    date_recheck_given?: string | null;
                    date_recheck_returned?: string | null;
                    recheck_status?: string | null;
                    status?: string;
                    notes?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    exam_id?: string;
                    class_id?: string;
                    section_id?: string | null;
                    subject_id?: string;
                    teacher_id?: string;
                    recheck_teacher_id?: string | null;
                    total_copies?: number;
                    date_given?: string;
                    date_returned?: string | null;
                    date_received_from_hall?: string | null;
                    date_recheck_given?: string | null;
                    date_recheck_returned?: string | null;
                    recheck_status?: string | null;
                    status?: string;
                    notes?: string | null;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "exam_paper_distributions_exam_id_fkey";
                        columns: ["exam_id"];
                        isOneToOne: false;
                        referencedRelation: "exams";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_paper_distributions_class_id_fkey";
                        columns: ["class_id"];
                        isOneToOne: false;
                        referencedRelation: "classes";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_paper_distributions_section_id_fkey";
                        columns: ["section_id"];
                        isOneToOne: false;
                        referencedRelation: "sections";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_paper_distributions_subject_id_fkey";
                        columns: ["subject_id"];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_paper_distributions_teacher_id_fkey";
                        columns: ["teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "exam_paper_distributions_recheck_teacher_id_fkey";
                        columns: ["recheck_teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            teacher_shifts: {
                Row: {
                    id: string;
                    teacher_id: string;
                    shift_date: string;
                    start_time: string;
                    end_time: string;
                    duty_type: string;
                    notes: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    teacher_id: string;
                    shift_date: string;
                    start_time: string;
                    end_time: string;
                    duty_type?: string;
                    notes?: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    teacher_id?: string;
                    shift_date?: string;
                    start_time?: string;
                    end_time?: string;
                    duty_type?: string;
                    notes?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "teacher_shifts_teacher_id_fkey";
                        columns: ["teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            leave_requests: {
                Row: {
                    id: string;
                    teacher_id: string;
                    start_date: string;
                    end_date: string;
                    reason: string;
                    status: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    teacher_id: string;
                    start_date: string;
                    end_date: string;
                    reason?: string;
                    status?: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    teacher_id?: string;
                    start_date?: string;
                    end_date?: string;
                    reason?: string;
                    status?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "leave_requests_teacher_id_fkey";
                        columns: ["teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            notices: {
                Row: {
                    id: string;
                    title: string;
                    content: string;
                    audience: string;
                    priority: string;
                    is_published: boolean;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    title: string;
                    content: string;
                    audience?: string;
                    priority?: string;
                    is_published?: boolean;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    title?: string;
                    content?: string;
                    audience?: string;
                    priority?: string;
                    is_published?: boolean;
                    created_at?: string;
                };
                Relationships: [];
            };
            payment_orders: {
                Row: {
                    id: string;
                    order_id: string;
                    student_id: string | null;
                    class_name: string;
                    section: string | null;
                    amount_due: number;
                    amount_paid: number;
                    discount: number;
                    fine: number;
                    currency: string;
                    fee_type: string;
                    fee_details: unknown;
                    year: number;
                    month: number | null;
                    status: string;
                    payment_method: string;
                    gateway: string;
                    gateway_payment_id: string | null;
                    gateway_transaction_id: string | null;
                    gateway_status: string | null;
                    gateway_response: unknown | null;
                    idempotency_key: string | null;
                    payer_id: string | null;
                    collected_by: string | null;
                    tuition_payment_id: string | null;
                    failure_reason: string | null;
                    note: string | null;
                    expires_at: string | null;
                    created_at: string;
                    updated_at: string;
                    completed_at: string | null;
                };
                Insert: {
                    id?: string;
                    order_id: string;
                    student_id?: string | null;
                    class_name: string;
                    section?: string | null;
                    amount_due: number;
                    amount_paid: number;
                    discount?: number;
                    fine?: number;
                    currency?: string;
                    fee_type: string;
                    fee_details?: unknown;
                    year: number;
                    month?: number | null;
                    status?: string;
                    payment_method: string;
                    gateway?: string;
                    gateway_payment_id?: string | null;
                    gateway_transaction_id?: string | null;
                    gateway_status?: string | null;
                    gateway_response?: unknown | null;
                    idempotency_key?: string | null;
                    payer_id?: string | null;
                    collected_by?: string | null;
                    tuition_payment_id?: string | null;
                    failure_reason?: string | null;
                    note?: string | null;
                    expires_at?: string | null;
                    created_at?: string;
                    updated_at?: string;
                    completed_at?: string | null;
                };
                Update: {
                    id?: string;
                    order_id?: string;
                    student_id?: string | null;
                    class_name?: string;
                    section?: string | null;
                    amount_due?: number;
                    amount_paid?: number;
                    discount?: number;
                    fine?: number;
                    currency?: string;
                    fee_type?: string;
                    fee_details?: unknown;
                    year?: number;
                    month?: number | null;
                    status?: string;
                    payment_method?: string;
                    gateway?: string;
                    gateway_payment_id?: string | null;
                    gateway_transaction_id?: string | null;
                    gateway_status?: string | null;
                    gateway_response?: unknown | null;
                    idempotency_key?: string | null;
                    payer_id?: string | null;
                    collected_by?: string | null;
                    tuition_payment_id?: string | null;
                    failure_reason?: string | null;
                    note?: string | null;
                    expires_at?: string | null;
                    created_at?: string;
                    updated_at?: string;
                    completed_at?: string | null;
                };
                Relationships: [];
            };
            payment_idempotency_keys: {
                Row: {
                    key: string;
                    scope: string;
                    request_hash: string;
                    user_id: string | null;
                    status: string;
                    lock_token?: string | null;
                    response_status: number | null;
                    response_body: unknown | null;
                    locked_at: string;
                    expires_at: string;
                    created_at: string;
                    updated_at: string;
                };
                Insert: {
                    key: string;
                    scope?: string;
                    request_hash: string;
                    user_id?: string | null;
                    status?: string;
                    lock_token?: string | null;
                    response_status?: number | null;
                    response_body?: unknown | null;
                    locked_at?: string;
                    expires_at?: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    key?: string;
                    scope?: string;
                    request_hash?: string;
                    user_id?: string | null;
                    status?: string;
                    lock_token?: string | null;
                    response_status?: number | null;
                    response_body?: unknown | null;
                    locked_at?: string;
                    expires_at?: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [];
            };
            daily_cash_closings: {
                Row: {
                    closing_date: string;
                    system_net_cash: number;
                    physical_cash: number;
                    variance: number;
                    denominations: Record<string, number>;
                    status: "locked" | "unlocked";
                    signed_by: string | null;
                    signed_by_name: string | null;
                    signed_at: string;
                    unlocked_by: string | null;
                    unlocked_reason: string | null;
                    unlocked_at: string | null;
                    updated_at: string;
                };
                Insert: {
                    closing_date: string;
                    system_net_cash?: number;
                    physical_cash?: number;
                    variance?: number;
                    denominations?: Record<string, number>;
                    status?: "locked" | "unlocked";
                    signed_by?: string | null;
                    signed_by_name?: string | null;
                    signed_at?: string;
                    unlocked_by?: string | null;
                    unlocked_reason?: string | null;
                    unlocked_at?: string | null;
                    updated_at?: string;
                };
                Update: {
                    closing_date?: string;
                    system_net_cash?: number;
                    physical_cash?: number;
                    variance?: number;
                    denominations?: Record<string, number>;
                    status?: "locked" | "unlocked";
                    signed_by?: string | null;
                    signed_by_name?: string | null;
                    signed_at?: string;
                    unlocked_by?: string | null;
                    unlocked_reason?: string | null;
                    unlocked_at?: string | null;
                    updated_at?: string;
                };
                Relationships: [];
            };
            payment_refunds: {
                Row: {
                    id: string;
                    refund_id: string;
                    payment_order_id: string | null;
                    tuition_payment_id: string | null;
                    amount: number;
                    reason: string;
                    gateway: string;
                    gateway_refund_id: string | null;
                    gateway_response: unknown | null;
                    status: string;
                    refunded_by: string | null;
                    idempotency_key: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    refund_id: string;
                    payment_order_id?: string | null;
                    tuition_payment_id?: string | null;
                    amount: number;
                    reason: string;
                    gateway?: string;
                    gateway_refund_id?: string | null;
                    gateway_response?: unknown | null;
                    status?: string;
                    refunded_by?: string | null;
                    idempotency_key?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    refund_id?: string;
                    payment_order_id?: string | null;
                    tuition_payment_id?: string | null;
                    amount?: number;
                    reason?: string;
                    gateway?: string;
                    gateway_refund_id?: string | null;
                    gateway_response?: unknown | null;
                    status?: string;
                    refunded_by?: string | null;
                    idempotency_key?: string | null;
                    created_at?: string;
                };
                Relationships: [];
            };
            payment_webhook_events: {
                Row: {
                    id: string;
                    gateway: string;
                    event_id: string;
                    event_type: string;
                    payload: unknown;
                    signature: string | null;
                    processed: boolean;
                    error: string | null;
                    received_at: string;
                    processed_at: string | null;
                };
                Insert: {
                    id?: string;
                    gateway: string;
                    event_id: string;
                    event_type: string;
                    payload: unknown;
                    signature?: string | null;
                    processed?: boolean;
                    error?: string | null;
                    received_at?: string;
                    processed_at?: string | null;
                };
                Update: {
                    id?: string;
                    gateway?: string;
                    event_id?: string;
                    event_type?: string;
                    payload?: unknown;
                    signature?: string | null;
                    processed?: boolean;
                    error?: string | null;
                    received_at?: string;
                    processed_at?: string | null;
                };
                Relationships: [];
            };
            routine_settings: {
                Row: {
                    id: string;
                    working_days: string[];
                    periods_per_day: number;
                    period_duration_minutes: number;
                    period_durations: number[] | null;
                    break_after_period: number;
                    break_duration_minutes: number;
                    class_start_time: string;
                    created_at: string;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    working_days?: string[];
                    periods_per_day?: number;
                    period_duration_minutes?: number;
                    period_durations?: number[] | null;
                    break_after_period?: number;
                    break_duration_minutes?: number;
                    class_start_time?: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    working_days?: string[];
                    periods_per_day?: number;
                    period_duration_minutes?: number;
                    period_durations?: number[] | null;
                    break_after_period?: number;
                    break_duration_minutes?: number;
                    class_start_time?: string;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [];
            };
            proxy_assignments: {
                Row: {
                    id: string;
                    leave_request_id: string | null;
                    routine_id: string;
                    assignment_date: string;
                    original_teacher_id: string;
                    proxy_teacher_id: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    leave_request_id?: string | null;
                    routine_id: string;
                    assignment_date: string;
                    original_teacher_id: string;
                    proxy_teacher_id: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    leave_request_id?: string | null;
                    routine_id?: string;
                    assignment_date?: string;
                    original_teacher_id?: string;
                    proxy_teacher_id?: string;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "proxy_assignments_leave_request_id_fkey";
                        columns: ["leave_request_id"];
                        isOneToOne: false;
                        referencedRelation: "leave_requests";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "proxy_assignments_routine_id_fkey";
                        columns: ["routine_id"];
                        isOneToOne: false;
                        referencedRelation: "class_routines";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "proxy_assignments_original_teacher_id_fkey";
                        columns: ["original_teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "proxy_assignments_proxy_teacher_id_fkey";
                        columns: ["proxy_teacher_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            profiles: {
                Row: {
                    id: string;
                    role: string;
                    full_name: string;
                    updated_at: string;
                };
                Insert: {
                    id: string;
                    role?: string;
                    full_name?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    role?: string;
                    full_name?: string;
                    updated_at?: string;
                };
                Relationships: [];
            };
            fee_structure: {
                Row: {
                    id: string;
                    class_name: string;
                    fee_type: string;
                    amount: number;
                    description: string | null;
                    academic_year: string;
                    is_active: boolean | null;
                    service_id?: string | null;
                    billing_frequency?: string;
                    effective_from?: string;
                    effective_to?: string | null;
                    created_at: string | null;
                };
                Insert: {
                    id?: string;
                    class_name: string;
                    fee_type: string;
                    amount: number;
                    description?: string | null;
                    academic_year: string;
                    is_active?: boolean | null;
                    service_id?: string | null;
                    billing_frequency?: string;
                    effective_from?: string;
                    effective_to?: string | null;
                    created_at?: string | null;
                };
                Update: {
                    id?: string;
                    class_name?: string;
                    fee_type?: string;
                    amount?: number;
                    description?: string | null;
                    academic_year?: string;
                    is_active?: boolean | null;
                    service_id?: string | null;
                    billing_frequency?: string;
                    effective_from?: string;
                    effective_to?: string | null;
                    created_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "fee_structure_service_id_fkey";
                        columns: ["service_id"];
                        isOneToOne: false;
                        referencedRelation: "services";
                        referencedColumns: ["id"];
                    }
                ];
            };
            tuition_payments: {
                Row: {
                    id: string;
                    receipt_number: string;
                    student_id: string | null;
                    student_name?: string | null;
                    roll?: string | null;
                    class_name: string;
                    section: string | null;
                    fee_type: string;
                    fee_details: unknown | null;
                    month: number | null;
                    year: number;
                    amount_due: number;
                    amount_paid: number;
                    discount: number | null;
                    fine: number | null;
                    payment_method: string | null;
                    collected_by: string | null;
                    payment_date: string | null;
                    note: string | null;
                    is_printed: boolean | null;
                    status: string;
                    void_reason: string | null;
                    voided_at: string | null;
                    voided_by: string | null;
                };
                Insert: {
                    id?: string;
                    receipt_number: string;
                    student_id?: string | null;
                    student_name?: string | null;
                    roll?: string | null;
                    class_name: string;
                    section?: string | null;
                    fee_type: string;
                    fee_details?: unknown | null;
                    month?: number | null;
                    year: number;
                    amount_due: number;
                    amount_paid: number;
                    discount?: number | null;
                    fine?: number | null;
                    payment_method?: string | null;
                    collected_by?: string | null;
                    payment_date?: string | null;
                    note?: string | null;
                    is_printed?: boolean | null;
                    status?: string;
                    void_reason?: string | null;
                    voided_at?: string | null;
                    voided_by?: string | null;
                };
                Update: {
                    id?: string;
                    receipt_number?: string;
                    student_id?: string | null;
                    student_name?: string | null;
                    roll?: string | null;
                    class_name?: string;
                    section?: string | null;
                    fee_type?: string;
                    fee_details?: unknown | null;
                    month?: number | null;
                    year?: number;
                    amount_due?: number;
                    amount_paid?: number;
                    discount?: number | null;
                    fine?: number | null;
                    payment_method?: string | null;
                    collected_by?: string | null;
                    payment_date?: string | null;
                    note?: string | null;
                    is_printed?: boolean | null;
                    status?: string;
                    void_reason?: string | null;
                    voided_at?: string | null;
                    voided_by?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "tuition_payments_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    }
                ];
            };
            salary_payments: {
                Row: {
                    id: string;
                    slip_number: string;
                    staff_id: string;
                    staff_type: string | null;
                    month: number;
                    year: number;
                    basic_salary: number;
                    allowances: unknown;
                    deductions: unknown;
                    gross_salary: number | null;
                    net_salary: number | null;
                    payment_method: string | null;
                    paid_by: string | null;
                    payment_date: string | null;
                    note: string | null;
                    is_printed: boolean | null;
                    status?: string | null;
                    cancel_reason?: string | null;
                    cancelled_by?: string | null;
                    cancelled_at?: string | null;
                };
                Insert: {
                    id?: string;
                    slip_number: string;
                    staff_id: string;
                    staff_type?: string | null;
                    month: number;
                    year: number;
                    basic_salary: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    gross_salary?: number | null;
                    net_salary?: number | null;
                    payment_method?: string | null;
                    paid_by?: string | null;
                    payment_date?: string | null;
                    note?: string | null;
                    is_printed?: boolean | null;
                    status?: string | null;
                    cancel_reason?: string | null;
                    cancelled_by?: string | null;
                    cancelled_at?: string | null;
                };
                Update: {
                    id?: string;
                    slip_number?: string;
                    staff_id?: string;
                    staff_type?: string | null;
                    month?: number;
                    year?: number;
                    basic_salary?: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    gross_salary?: number | null;
                    net_salary?: number | null;
                    payment_method?: string | null;
                    paid_by?: string | null;
                    payment_date?: string | null;
                    note?: string | null;
                    is_printed?: boolean | null;
                    status?: string | null;
                    cancel_reason?: string | null;
                    cancelled_by?: string | null;
                    cancelled_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "salary_payments_staff_id_fkey";
                        columns: ["staff_id"];
                        isOneToOne: false;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            income_entries: {
                Row: {
                    id: string;
                    category: string;
                    amount: number;
                    description: string;
                    received_from: string | null;
                    payment_method: string | null;
                    received_by: string | null;
                    income_date: string;
                    academic_year: string | null;
                    month: number | null;
                    year: number | null;
                    reference_type: string | null;
                    reference_id: string | null;
                    created_at: string | null;
                };
                Insert: {
                    id?: string;
                    category: string;
                    amount: number;
                    description: string;
                    received_from?: string | null;
                    payment_method?: string | null;
                    received_by?: string | null;
                    income_date: string;
                    academic_year?: string | null;
                    month?: number | null;
                    year?: number | null;
                    reference_type?: string | null;
                    reference_id?: string | null;
                    created_at?: string | null;
                };
                Update: {
                    id?: string;
                    category?: string;
                    amount?: number;
                    description?: string;
                    received_from?: string | null;
                    payment_method?: string | null;
                    received_by?: string | null;
                    income_date?: string;
                    academic_year?: string | null;
                    month?: number | null;
                    year?: number | null;
                    reference_type?: string | null;
                    reference_id?: string | null;
                    created_at?: string | null;
                };
                Relationships: [];
            };
            expense_entries: {
                Row: {
                    id: string;
                    category: string;
                    amount: number;
                    description: string;
                    vendor: string | null;
                    payment_method: string | null;
                    paid_by: string | null;
                    expense_date: string;
                    receipt_url: string | null;
                    month: number | null;
                    year: number | null;
                    reference_type: string | null;
                    reference_id: string | null;
                    created_at: string | null;
                };
                Insert: {
                    id?: string;
                    category: string;
                    amount: number;
                    description: string;
                    vendor?: string | null;
                    payment_method?: string | null;
                    paid_by?: string | null;
                    expense_date: string;
                    receipt_url?: string | null;
                    month?: number | null;
                    year?: number | null;
                    reference_type?: string | null;
                    reference_id?: string | null;
                    created_at?: string | null;
                };
                Update: {
                    id?: string;
                    category?: string;
                    amount?: number;
                    description?: string;
                    vendor?: string | null;
                    payment_method?: string | null;
                    paid_by?: string | null;
                    expense_date?: string;
                    receipt_url?: string | null;
                    month?: number | null;
                    year?: number | null;
                    reference_type?: string | null;
                    reference_id?: string | null;
                    created_at?: string | null;
                };
                Relationships: [];
            };
            finance_audit_logs: {
                Row: {
                    id: string;
                    actor_id: string | null;
                    actor_name: string | null;
                    action: string;
                    target_table: string;
                    target_id: string;
                    details: unknown | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    actor_id?: string | null;
                    actor_name?: string | null;
                    action: string;
                    target_table: string;
                    target_id: string;
                    details?: unknown | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    actor_id?: string | null;
                    actor_name?: string | null;
                    action?: string;
                    target_table?: string;
                    target_id?: string;
                    details?: unknown | null;
                    created_at?: string;
                };
                Relationships: [];
            };
            staff_salary_config: {
                Row: {
                    id: string;
                    staff_id: string;
                    basic_salary: number;
                    allowances: unknown;
                    deductions: unknown;
                    effective_from: string;
                    is_active: boolean | null;
                    created_at: string | null;
                };
                Insert: {
                    id?: string;
                    staff_id: string;
                    basic_salary: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    effective_from: string;
                    is_active?: boolean | null;
                    created_at?: string | null;
                };
                Update: {
                    id?: string;
                    staff_id?: string;
                    basic_salary?: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    effective_from?: string;
                    is_active?: boolean | null;
                    created_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "staff_salary_config_staff_id_fkey";
                        columns: ["staff_id"];
                        isOneToOne: true;
                        referencedRelation: "teachers";
                        referencedColumns: ["id"];
                    }
                ];
            };
            staff_salary_configs: {
                Row: {
                    id: string;
                    staff_id: string;
                    basic_salary: number;
                    allowances: unknown;
                    deductions: unknown;
                    effective_from: string;
                    is_active: boolean | null;
                    created_at: string | null;
                };
                Insert: {
                    id?: string;
                    staff_id: string;
                    basic_salary: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    effective_from: string;
                    is_active?: boolean | null;
                    created_at?: string | null;
                };
                Update: {
                    id?: string;
                    staff_id?: string;
                    basic_salary?: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    effective_from?: string;
                    is_active?: boolean | null;
                    created_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "staff_salary_configs_staff_id_fkey";
                        columns: ["staff_id"];
                        isOneToOne: true;
                        referencedRelation: "staffs";
                        referencedColumns: ["id"];
                    }
                ];
            };
            staff_salary_payments: {
                Row: {
                    id: string;
                    slip_number: string;
                    staff_id: string;
                    month: number;
                    year: number;
                    basic_salary: number;
                    allowances: unknown;
                    deductions: unknown;
                    gross_salary: number | null;
                    net_salary: number | null;
                    payment_method: string | null;
                    paid_by: string | null;
                    payment_date: string | null;
                    note: string | null;
                    is_printed: boolean | null;
                    status?: string | null;
                    cancel_reason?: string | null;
                    cancelled_by?: string | null;
                    cancelled_at?: string | null;
                };
                Insert: {
                    id?: string;
                    slip_number: string;
                    staff_id: string;
                    month: number;
                    year: number;
                    basic_salary: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    gross_salary?: number | null;
                    net_salary?: number | null;
                    payment_method?: string | null;
                    paid_by?: string | null;
                    payment_date?: string | null;
                    note?: string | null;
                    is_printed?: boolean | null;
                    status?: string | null;
                    cancel_reason?: string | null;
                    cancelled_by?: string | null;
                    cancelled_at?: string | null;
                };
                Update: {
                    id?: string;
                    slip_number?: string;
                    staff_id?: string;
                    month?: number;
                    year?: number;
                    basic_salary?: number;
                    allowances?: unknown;
                    deductions?: unknown;
                    gross_salary?: number | null;
                    net_salary?: number | null;
                    payment_method?: string | null;
                    paid_by?: string | null;
                    payment_date?: string | null;
                    note?: string | null;
                    is_printed?: boolean | null;
                    status?: string | null;
                    cancel_reason?: string | null;
                    cancelled_by?: string | null;
                    cancelled_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "staff_salary_payments_staff_id_fkey";
                        columns: ["staff_id"];
                        isOneToOne: false;
                        referencedRelation: "staffs";
                        referencedColumns: ["id"];
                    }
                ];
            };
            promotion_logs: {
                Row: {
                    id: string;
                    academic_year_from: string;
                    academic_year_to: string;
                    promoted_count: number;
                    archived_count: number;
                    examinee_count: number;
                    snapshot: Record<string, unknown>;
                    performed_at: string;
                    is_undone: boolean;
                    undone_at: string | null;
                };
                Insert: {
                    id?: string;
                    academic_year_from: string;
                    academic_year_to: string;
                    promoted_count?: number;
                    archived_count?: number;
                    examinee_count?: number;
                    snapshot?: Record<string, unknown>;
                    performed_at?: string;
                    is_undone?: boolean;
                    undone_at?: string | null;
                };
                Update: {
                    id?: string;
                    academic_year_from?: string;
                    academic_year_to?: string;
                    promoted_count?: number;
                    archived_count?: number;
                    examinee_count?: number;
                    snapshot?: Record<string, unknown>;
                    performed_at?: string;
                    is_undone?: boolean;
                    undone_at?: string | null;
                };
                Relationships: [];
            };
            archived_students: {
                Row: {
                    id: string;
                    original_student_id: string | null;
                    student_id_text: string | null;
                    class_name: string;
                    section_name: string;
                    roll: string;
                    name: string;
                    gender: string;
                    father_name: string;
                    mother_name: string;
                    date_of_birth: string;
                    phone: string;
                    guardian_email?: string | null;
                    portal_token_version?: number | null;
                    address: string;
                    blood_group: string;
                    group_name: string | null;
                    final_total_marks: number;
                    final_total_full_marks: number;
                    final_gpa: number;
                    final_grade: string;
                    final_position: number | null;
                    marks_snapshot: unknown;
                    old_class_id: string | null;
                    old_section_id: string | null;
                    archived_year: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    original_student_id?: string | null;
                    student_id_text?: string | null;
                    class_name: string;
                    section_name: string;
                    roll: string;
                    name: string;
                    gender?: string;
                    father_name?: string;
                    mother_name?: string;
                    date_of_birth?: string;
                    phone?: string;
                    guardian_email?: string | null;
                    portal_token_version?: number | null;
                    address?: string;
                    blood_group?: string;
                    group_name?: string | null;
                    final_total_marks?: number;
                    final_total_full_marks?: number;
                    final_gpa?: number;
                    final_grade?: string;
                    final_position?: number | null;
                    marks_snapshot?: unknown;
                    old_class_id?: string | null;
                    old_section_id?: string | null;
                    archived_year: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    original_student_id?: string | null;
                    student_id_text?: string | null;
                    class_name?: string;
                    section_name?: string;
                    roll?: string;
                    name?: string;
                    gender?: string;
                    father_name?: string;
                    mother_name?: string;
                    date_of_birth?: string;
                    phone?: string;
                    guardian_email?: string | null;
                    portal_token_version?: number | null;
                    address?: string;
                    blood_group?: string;
                    group_name?: string | null;
                    final_total_marks?: number;
                    final_total_full_marks?: number;
                    final_gpa?: number;
                    final_grade?: string;
                    final_position?: number | null;
                    marks_snapshot?: unknown;
                    old_class_id?: string | null;
                    old_section_id?: string | null;
                    archived_year?: string;
                    created_at?: string;
                };
                Relationships: [];
            };
            services: {
                Row: {
                    id: string;
                    code: string;
                    name: string;
                    description: string | null;
                    category: string;
                    is_mandatory: boolean;
                    is_active: boolean;
                    created_at: string;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    code: string;
                    name: string;
                    description?: string | null;
                    category: string;
                    is_mandatory?: boolean;
                    is_active?: boolean;
                    created_at?: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    code?: string;
                    name?: string;
                    description?: string | null;
                    category?: string;
                    is_mandatory?: boolean;
                    is_active?: boolean;
                    created_at?: string;
                    updated_at?: string;
                };
                Relationships: [];
            };
            student_ledger: {
                Row: {
                    id: string;
                    student_id: string;
                    transaction_type: string;
                    fee_type: string;
                    service_id: string | null;
                    period_month: number | null;
                    period_year: number;
                    exam_name: string | null;
                    debit_amount: number;
                    credit_amount: number;
                    running_balance: number;
                    reference_table: string;
                    reference_id: string | null;
                    receipt_number: string | null;
                    note: string | null;
                    created_by: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    student_id: string;
                    transaction_type: string;
                    fee_type: string;
                    service_id?: string | null;
                    period_month?: number | null;
                    period_year: number;
                    exam_name?: string | null;
                    debit_amount?: number;
                    credit_amount?: number;
                    running_balance?: number;
                    reference_table: string;
                    reference_id?: string | null;
                    receipt_number?: string | null;
                    note?: string | null;
                    created_by?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    student_id?: string;
                    transaction_type?: string;
                    fee_type?: string;
                    service_id?: string | null;
                    period_month?: number | null;
                    period_year?: number;
                    exam_name?: string | null;
                    debit_amount?: number;
                    credit_amount?: number;
                    running_balance?: number;
                    reference_table?: string;
                    reference_id?: string | null;
                    receipt_number?: string | null;
                    note?: string | null;
                    created_by?: string | null;
                    created_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "student_ledger_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "student_ledger_service_id_fkey";
                        columns: ["service_id"];
                        isOneToOne: false;
                        referencedRelation: "services";
                        referencedColumns: ["id"];
                    }
                ];
            };
            fee_settings: {
                Row: {
                    id: string;
                    key: string;
                    value: unknown;
                    description: string | null;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    key: string;
                    value: unknown;
                    description?: string | null;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    key?: string;
                    value?: unknown;
                    description?: string | null;
                    updated_at?: string;
                };
                Relationships: [];
            };
            document_sequences: {
                Row: {
                    prefix: string;
                    last_val: number;
                    updated_at: string;
                };
                Insert: {
                    prefix: string;
                    last_val?: number;
                    updated_at?: string;
                };
                Update: {
                    prefix?: string;
                    last_val?: number;
                    updated_at?: string;
                };
                Relationships: [];
            };
            issued_certificates: {
                Row: {
                    id: string;
                    serial_number: string;
                    certificate_type: string;
                    student_id: string | null;
                    student_name: string;
                    student_roll: string | null;
                    class_name: string | null;
                    academic_year: string | null;
                    metadata: Record<string, unknown>;
                    issued_by: string | null;
                    issued_at: string;
                    revoked_at: string | null;
                    revoke_reason: string | null;
                };
                Insert: {
                    id?: string;
                    serial_number: string;
                    certificate_type: string;
                    student_id?: string | null;
                    student_name: string;
                    student_roll?: string | null;
                    class_name?: string | null;
                    academic_year?: string | null;
                    metadata?: Record<string, unknown>;
                    issued_by?: string | null;
                    issued_at?: string;
                    revoked_at?: string | null;
                    revoke_reason?: string | null;
                };
                Update: {
                    id?: string;
                    serial_number?: string;
                    certificate_type?: string;
                    student_id?: string | null;
                    student_name?: string;
                    student_roll?: string | null;
                    class_name?: string | null;
                    academic_year?: string | null;
                    metadata?: Record<string, unknown>;
                    issued_by?: string | null;
                    issued_at?: string;
                    revoked_at?: string | null;
                    revoke_reason?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "issued_certificates_student_id_fkey";
                        columns: ["student_id"];
                        isOneToOne: false;
                        referencedRelation: "students";
                        referencedColumns: ["id"];
                    }
                ];
            };
        };
        Views: {
            [_ in never]: never;
        };
        Functions: {
            profile_role: {
                Args: Record<string, never>;
                Returns: string | null;
            };
            preview_yearly_promotion: {
                Args: Record<string, never>;
                Returns: Record<string, unknown>;
            };
            perform_yearly_promotion: {
                Args: { p_target_year?: string; p_holdback_student_ids?: string[] };
                Returns: Record<string, unknown>;
            };
            undo_yearly_promotion: {
                Args: { p_log_id: string };
                Returns: Record<string, unknown>;
            };
            next_document_number: {
                Args: { p_prefix: string; p_year?: number; p_pad?: number };
                Returns: string;
            };
            verify_document_by_serial: {
                Args: { p_serial: string };
                Returns: Record<string, unknown>;
            };
            get_active_portal_classes: {
                Args: Record<PropertyKey, never>;
                Returns: {
                    id: string;
                    name: string;
                    numeric_value: number | null;
                    student_count: number;
                }[];
            };
            get_finance_summary_stats: {
                Args: { p_year?: number | null };
                Returns: Record<string, unknown>;
            };
            collect_tuition_atomic: {
                Args: {
                    p_receipt_number: string;
                    p_student_id: string;
                    p_student_name: string;
                    p_roll: string | null;
                    p_class_name: string;
                    p_section: string;
                    p_fee_type: string;
                    p_fee_details: unknown;
                    p_month: number | null;
                    p_year: number;
                    p_amount_due: number;
                    p_amount_paid: number;
                    p_discount: number;
                    p_fine: number;
                    p_payment_method: string;
                    p_collected_by: string | null;
                    p_payment_date: string;
                    p_note: string | null;
                    p_income_category: string;
                    p_income_description: string;
                    p_income_date: string;
                    p_income_month: number;
                    p_order_id: string;
                    p_idempotency_key: string | null;
                    p_actor_name: string;
                };
                Returns: Record<string, unknown>;
            };
            process_payment_refund_atomic: {
                Args: {
                    p_refund_id: string;
                    p_payment_order_id: string | null;
                    p_tuition_payment_id: string | null;
                    p_amount: number;
                    p_reason: string;
                    p_gateway: string;
                    p_gateway_refund_id: string | null;
                    p_gateway_response: unknown;
                    p_refunded_by: string;
                    p_actor_name: string;
                    p_idempotency_key: string | null;
                    p_expense_date: string;
                };
                Returns: Record<string, unknown>;
            };
            void_tuition_payment_atomic: {
                Args: {
                    p_payment_id: string;
                    p_reason: string;
                    p_actor_id: string | null;
                    p_actor_name: string;
                };
                Returns: Record<string, unknown>;
            };
            create_leave_request_with_proxies: {
                Args: {
                    p_teacher_id: string;
                    p_start_date: string;
                    p_end_date: string;
                    p_reason: string | null;
                    p_proxies: unknown;
                };
                Returns: Record<string, unknown>;
            };
            disburse_teacher_salary_atomic: {
                Args: {
                    p_slip_number: string;
                    p_staff_id: string;
                    p_month: number;
                    p_year: number;
                    p_basic_salary: number;
                    p_allowances: unknown;
                    p_deductions: unknown;
                    p_gross_salary: number;
                    p_net_salary: number;
                    p_payment_method: string;
                    p_paid_by: string | null;
                    p_payment_date: string;
                    p_expense_date: string;
                    p_note: string | null;
                    p_staff_name: string;
                    p_month_name: string;
                    p_actor_name: string;
                };
                Returns: Record<string, unknown>;
            };
            disburse_staff_salary_atomic: {
                Args: {
                    p_slip_number: string;
                    p_staff_id: string;
                    p_month: number;
                    p_year: number;
                    p_basic_salary: number;
                    p_allowances: unknown;
                    p_deductions: unknown;
                    p_gross_salary: number;
                    p_net_salary: number;
                    p_payment_method: string;
                    p_paid_by: string | null;
                    p_payment_date: string;
                    p_expense_date: string;
                    p_note: string | null;
                    p_staff_name: string;
                    p_month_name: string;
                    p_actor_name: string;
                };
                Returns: Record<string, unknown>;
            };
            get_scoped_class_counts: {
                Args: Record<PropertyKey, never>;
                Returns: {
                    class_id: string;
                    section_id: string;
                    student_count: number;
                }[];
            };
            get_student_present_counts: {
                Args: {
                    p_student_ids: string[];
                    p_start_date?: string | null;
                    p_end_date?: string | null;
                };
                Returns: {
                    student_id: string;
                    present_count: number;
                }[];
            };
            get_exam_dashboard_stats: {
                Args: { p_exam_id: string };
                Returns: Record<string, unknown>;
            };
            get_monthly_finance_breakdown: {
                Args: { p_year: number; p_month: number };
                Returns: Record<string, unknown>;
            };
            get_yearly_finance_breakdown: {
                Args: { p_year: number };
                Returns: Record<string, unknown>;
            };
            get_finance_overview_summary: {
                Args: Record<PropertyKey, never>;
                Returns: {
                    total_revenue: number;
                    total_tuition: number;
                    total_other_income: number;
                    total_expense: number;
                    net_balance: number;
                    total_students: number;
                    total_classes: number;
                    total_exams: number;
                }[];
            };
        };
        Enums: {
            [_ in never]: never;
        };
        CompositeTypes: {
            [_ in never]: never;
        };
    };
};

// Convenience types
export type SchoolInfo = Database["public"]["Tables"]["school_info"]["Row"];
export type Class = Database["public"]["Tables"]["classes"]["Row"];
export type Section = Database["public"]["Tables"]["sections"]["Row"];
export type Subject = Database["public"]["Tables"]["subjects"]["Row"];
export type Student = Database["public"]["Tables"]["students"]["Row"];
export type Exam = Database["public"]["Tables"]["exams"]["Row"];
export type GradingRule = Database["public"]["Tables"]["grading_rules"]["Row"];
export type ExamSubjectConfig = Database["public"]["Tables"]["exam_subject_config"]["Row"];
export type Mark = Database["public"]["Tables"]["marks"]["Row"];
export type Result = Database["public"]["Tables"]["results"]["Row"];
export type FinalResult = Database["public"]["Tables"]["final_results"]["Row"];
export type FinalResultDetail = Database["public"]["Tables"]["final_result_details"]["Row"];
export type ArchivedStudent = Database["public"]["Tables"]["archived_students"]["Row"];
export type SheetConfig = Database["public"]["Tables"]["sheet_configs"]["Row"];
export type AttendanceRecord = Database["public"]["Tables"]["attendance_records"]["Row"];
export type Teacher = Database["public"]["Tables"]["teachers"]["Row"];
export type Room = Database["public"]["Tables"]["rooms"]["Row"];
export type ClassRoutine = Database["public"]["Tables"]["class_routines"]["Row"];
export type ClassTeacherAssignment = Database["public"]["Tables"]["class_teacher_assignments"]["Row"];
export type ExamSchedule = Database["public"]["Tables"]["exam_schedules"]["Row"];
export type ExamRoutineConfig = Database["public"]["Tables"]["exam_routine_configs"]["Row"];
export type TeacherShift = Database["public"]["Tables"]["teacher_shifts"]["Row"];
export type LeaveRequest = Database["public"]["Tables"]["leave_requests"]["Row"];
export type Notice = Database["public"]["Tables"]["notices"]["Row"];
export type RoutineSettingsRow = Database["public"]["Tables"]["routine_settings"]["Row"];
export type ProxyAssignment = Database["public"]["Tables"]["proxy_assignments"]["Row"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type PromotionLog = Database["public"]["Tables"]["promotion_logs"]["Row"];
export type ExamSeatPlan = Database["public"]["Tables"]["exam_seat_plans"]["Row"];
export type ExamDuty = Database["public"]["Tables"]["exam_duties"]["Row"];
export type ExamPaperDistribution = Database["public"]["Tables"]["exam_paper_distributions"]["Row"];
export type Staff = Database["public"]["Tables"]["staffs"]["Row"];
export type FeeStructure = Database["public"]["Tables"]["fee_structure"]["Row"];
export type TuitionPayment = Database["public"]["Tables"]["tuition_payments"]["Row"];
export type SalaryPayment = Database["public"]["Tables"]["salary_payments"]["Row"];
export type IncomeEntry = Database["public"]["Tables"]["income_entries"]["Row"];
export type ExpenseEntry = Database["public"]["Tables"]["expense_entries"]["Row"];
export type FinanceAuditLog = Database["public"]["Tables"]["finance_audit_logs"]["Row"];
export type StaffSalaryConfig = Database["public"]["Tables"]["staff_salary_configs"]["Row"];
export type StaffSalaryPayment = Database["public"]["Tables"]["staff_salary_payments"]["Row"];
export type PaymentOrder = Database["public"]["Tables"]["payment_orders"]["Row"];
export type PaymentIdempotencyKey = Database["public"]["Tables"]["payment_idempotency_keys"]["Row"];
export type PaymentRefund = Database["public"]["Tables"]["payment_refunds"]["Row"];
export type PaymentWebhookEvent = Database["public"]["Tables"]["payment_webhook_events"]["Row"];
export type Service = Database["public"]["Tables"]["services"]["Row"];
export type StudentLedgerEntry = Database["public"]["Tables"]["student_ledger"]["Row"];
export type FeeSetting = Database["public"]["Tables"]["fee_settings"]["Row"];
export type DocumentSequence = Database["public"]["Tables"]["document_sequences"]["Row"];
export type IssuedCertificate = Database["public"]["Tables"]["issued_certificates"]["Row"];

