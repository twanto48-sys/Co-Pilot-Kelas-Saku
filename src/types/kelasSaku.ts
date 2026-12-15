export type AppMode = 'siswa' | 'guru';

export type GuruStudioTab = 'rombel' | 'miskonsepsi' | 'kuis';

export type TeacherRole = 'guru' | 'inisiator';

export interface RombelStudent {
  id: string;
  rombelId: string;
  studentName: string;
  ownerUid: string;
}

export interface Rombel {
  id: string;
  name: string;
  gradeLevel: string;
  subject: string;
  teacherName: string;
  ownerUid: string;
  materialTitle: string;
  materialContent: string;
  students: RombelStudent[];
}

export interface TeacherAccessRecord {
  id: string; // normalized lowercase email
  email: string;
  displayName: string;
  schoolClass: string;
  role: TeacherRole;
  active: boolean;
  addedByUid: string;
  addedByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaAttachment {
  name: string;
  mimeType: string;
  data: string; // base64 tanpa prefix data:
  previewUrl?: string;
}

export interface MateriGuru {
  id: string;
  title: string;
  subject: string;
  gradeLevel: string;
  content: string;
  attachment?: MediaAttachment | null;
}

export interface StudentChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  photoPreviewUrl?: string;
  timestamp: string;
  blockedBySafety?: boolean;
}

export interface StudentErrorLog {
  id: string;
  studentName: string;
  question: string;
  studentAttempt: string;
  errorNote: string;
  recordedAt: string;
  source: 'Sesi Siswa' | 'Catatan Kelas';
}

export interface MisconceptionPattern {
  title: string;
  frequencyNote: string;
  description: string;
  exampleError: string;
}

export interface MisconceptionAnalysisResult {
  summaryOverview: string;
  patterns: MisconceptionPattern[];
  classAnalogy: {
    title: string;
    explanation: string;
    classroomTip: string;
  };
}

export type QuizDifficulty = 'Mudah' | 'Sedang' | 'Tantangan';
export type QuizQuestionType = 'Pilihan Ganda' | 'Isian Singkat' | 'Campuran';

export interface QuizQuestionItem {
  number: number;
  difficulty: QuizDifficulty | string;
  type: 'Pilihan Ganda' | 'Isian Singkat' | string;
  question: string;
  options: string[];
  answerKey: string;
  explanation: string;
}

export interface QuizGenerationResult {
  quizTitle: string;
  questions: QuizQuestionItem[];
}
