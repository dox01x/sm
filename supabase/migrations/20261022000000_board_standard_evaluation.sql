-- Migration: 20261022000000_board_standard_evaluation.sql
-- Add configurable Board Standard (SSC / Dakhil) examination evaluation settings to school_info

ALTER TABLE public.school_info
ADD COLUMN IF NOT EXISTS board_evaluation_mode TEXT DEFAULT 'normal' 
  CHECK (board_evaluation_mode IN ('normal', 'board_standard')),
ADD COLUMN IF NOT EXISTS board_evaluation_classes TEXT[] DEFAULT ARRAY['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'],
ADD COLUMN IF NOT EXISTS board_evaluation_exam_scope TEXT DEFAULT 'all'
  CHECK (board_evaluation_exam_scope IN ('all', 'specific')),
ADD COLUMN IF NOT EXISTS board_evaluation_exam_ids UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN IF NOT EXISTS board_subject_pairs JSONB DEFAULT '[
  {"name": "Bangla", "paper1": "Bangla 1st Paper", "paper2": "Bangla 2nd Paper", "fullMarks": 200, "passMarks": 66, "enabled": true},
  {"name": "English", "paper1": "English 1st Paper", "paper2": "English 2nd Paper", "fullMarks": 200, "passMarks": 66, "enabled": true},
  {"name": "Arabic", "paper1": "Arabic 1st Paper", "paper2": "Arabic 2nd Paper", "fullMarks": 200, "passMarks": 66, "enabled": true},
  {"name": "Quran & Hadith", "paper1": "Quran Majid & Tajweed", "paper2": "Hadith Sharif", "fullMarks": 200, "passMarks": 66, "enabled": true}
]'::jsonb;

