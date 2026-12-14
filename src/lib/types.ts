export type DocumentCategory = "cours" | "exercices" | "etudes_de_cas" | "examens";
export type DocumentStatus = "uploaded" | "processing" | "ready" | "needs_review" | "error";

export interface Subject {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Chapter {
  id: string;
  subject_id: string;
  name: string;
  position: number;
  created_at: string;
}

export interface Subcategory {
  id: string;
  subject_id: string;
  category: DocumentCategory;
  name: string;
}

export interface AiSuggestion {
  subject_id: string | null;
  subject_name: string;
  is_new_subject: boolean;
  category: DocumentCategory;
  chapter: string | null;
  title: string;
  theme: string | null;
  date: string | null;
  description: string;
  confidence: number;
  reasoning: string;
}

export interface DocumentRow {
  id: string;
  user_id: string;
  subject_id: string | null;
  category: DocumentCategory | null;
  chapter_id: string | null;
  subcategory_id: string | null;
  title: string;
  original_filename: string;
  mime_type: string;
  file_ext: string;
  size_bytes: number;
  storage_path: string;
  content_hash: string;
  current_version: number;
  status: DocumentStatus;
  error_message: string | null;
  page_count: number | null;
  theme: string | null;
  description: string | null;
  doc_date: string | null;
  ai_suggestion: AiSuggestion | null;
  ai_confidence: number | null;
  source: "upload" | "drive";
  drive_file_id: string | null;
  view_count: number;
  last_viewed_at: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersion {
  id: string;
  document_id: string;
  version: number;
  storage_path: string;
  content_hash: string;
  size_bytes: number;
  original_filename: string;
  created_at: string;
}

export interface SourceRef {
  index: number;
  document_id: string;
  title: string;
  subject: string | null;
  chapter: string | null;
  page: number | null;
  excerpt: string;
}

export interface Conversation {
  id: string;
  title: string;
  scope: ChatScope;
  created_at: string;
  updated_at: string;
}

export type ChatScope =
  | { type: "all" }
  | { type: "subject"; subject_id: string; category?: DocumentCategory | null }
  | { type: "document"; document_id: string };

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceRef[];
  created_at: string;
}

export interface RevisionSheet {
  id: string;
  subject_id: string | null;
  chapter_id: string | null;
  document_ids: string[];
  kind: string;
  title: string;
  content: string;
  sources: SourceRef[];
  created_at: string;
  updated_at: string;
}

export type QuestionType = "single" | "multiple" | "true_false";

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  question: string;
  options: string[];
  correct: number[];
  explanation: string;
  source: string | null;
}

export interface Quiz {
  id: string;
  subject_id: string | null;
  chapter_id: string | null;
  title: string;
  difficulty: string;
  is_exam: boolean;
  time_limit_minutes: number | null;
  questions: QuizQuestion[];
  created_at: string;
}

export interface QuizAttempt {
  id: string;
  quiz_id: string;
  subject_id: string | null;
  answers: Record<string, number[]>;
  score: number;
  total: number;
  correction_mode: "immediate" | "deferred";
  completed_at: string;
}

export interface DifficultNotion {
  id: string;
  subject_id: string | null;
  term: string;
  note: string | null;
  document_id: string | null;
  mastered: boolean;
  created_at: string;
}

export interface RevisionSession {
  id: string;
  title: string;
  subject_id: string | null;
  planned_for: string | null;
  items: { type: "document" | "sheet" | "quiz"; id: string; title: string; done?: boolean }[];
  notes: string | null;
  status: "planned" | "in_progress" | "done";
  created_at: string;
}

export interface Activity {
  id: number;
  type: string;
  label: string;
  item_type: string | null;
  item_id: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  display_name: string | null;
  program: string;
  settings: { autoClassify: boolean; confidenceThreshold: number };
}
