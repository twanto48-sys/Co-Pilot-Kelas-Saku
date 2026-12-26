export type AppMode = 'siswa' | 'guru';

export type StudentPortalTab = 'hari_ini' | 'terdahulu' | 'simulasi_tka';

export type GuruStudioTab =
  | 'materi'
  | 'rombel'
  | 'kuis'
  | 'arsip'
  | 'miskonsepsi'
  | 'simulasi_tka';

export type TeacherRole = 'guru' | 'guru_pabp' | 'guru_pjok' | 'inisiator';

export interface RombelStudent {
  id: string;
  rombelId: string;
  studentName: string;
  ownerUid: string;
}

export interface RombelMaterialEntry {
  id: string;
  rombelId: string;
  ownerUid: string;
  authorName: string;
  title: string;
  subject: string;
  gradeLevel: string;
  content: string;
  createdAtMs: number;
  isLegacyFallback?: boolean;
}

export interface Rombel {
  id: string;
  name: string;
  schoolName?: string;
  gradeLevel: string;
  subject: string;
  teacherName: string;
  ownerUid: string;
  materialTitle: string;
  materialContent: string;
  materialUpdatedAtMs: number;
  isPublished: boolean;
  materials: RombelMaterialEntry[];
  students: RombelStudent[];
}

export interface TeacherAccessRecord {
  id: string; // normalized lowercase email
  email: string;
  displayName: string;
  schoolName?: string;
  schoolClass: string;
  assignedClasses?: string[];
  kelas_diampu?: string[];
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

export interface TeacherSavedMaterial {
  id: string;
  ownerUid: string;
  title: string;
  subject: string;
  gradeLevel: string;
  content: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherMasterStudent {
  id: string;
  ownerUid: string;
  studentName: string;
  classLabel: string;
  createdAt?: unknown;
  updatedAt?: unknown;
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
  rombelId?: string;
  rombelName?: string;
  studentId?: string;
  studentName: string;
  question: string;
  studentAttempt: string;
  errorNote: string;
  recordedAt: string;
  source: 'Sesi Siswa' | 'Catatan Kelas';
  createdAt?: unknown;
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

export interface SavedMisconceptionAnalysis {
  id: string;
  ownerUid: string;
  rombelName: string;
  materiTitle: string;
  subject: string;
  gradeLevel: string;
  summaryOverview: string;
  patterns: MisconceptionPattern[];
  classAnalogy: {
    title: string;
    explanation: string;
    classroomTip: string;
  };
  logCount: number;
  recordedAt: string;
  createdAt?: unknown;
}

export type QuizDifficulty = 'Mudah' | 'Sedang' | 'Tantangan';
export type QuizQuestionType = 'Pilihan Ganda' | 'Isian Singkat' | 'Campuran';

export interface QuizQuestionItem {
  id?: string;
  number: number;
  difficulty: QuizDifficulty | string;
  type: 'Pilihan Ganda' | 'Isian Singkat' | string;
  question: string;
  options: string[];
  answerKey: string;
  explanation: string;
  scoreWeight?: number;
}

export interface QuizGenerationResult {
  quizTitle: string;
  questions: QuizQuestionItem[];
}

export interface SavedQuizQuestion {
  id: string;
  number: number;
  difficulty: QuizDifficulty | string;
  type: 'Pilihan Ganda' | 'Isian Singkat';
  question: string;
  options: string[];
  answerKey: string;
  explanation: string;
  scoreWeight: number;
}

export interface SavedQuiz {
  id: string;
  ownerUid: string;
  ownerName: string;
  title: string;
  subject: string;
  gradeLevel: string;
  sourceType: 'manual' | 'materi_ai';
  questions: SavedQuizQuestion[];
  totalMaxScore: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicExamQuestion {
  id: string;
  number: number;
  difficulty: string;
  type: 'Pilihan Ganda' | 'Isian Singkat' | string;
  question: string;
  options: string[];
  scoreWeight: number;
}

export interface ExamAssignmentRecord {
  id: string;
  assignmentId: string;
  ownerUid: string;
  ownerName: string;
  rombelId: string;
  rombelName: string;
  quizId: string;
  quizTitle: string;
  subject: string;
  gradeLevel: string;
  active: boolean;
  singleAttempt: boolean;
  questionCount: number;
  totalMaxScore: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamSubmissionAnswerItem {
  questionId: string;
  number: number;
  userAnswer: string;
  isCorrect: boolean;
  earnedScore: number;
  maxScore: number;
}

export interface ExamSubmissionRecord {
  id: string;
  assignmentId: string;
  ownerUid: string;
  rombelId: string;
  rombelName: string;
  quizId: string;
  quizTitle: string;
  studentId: string;
  studentName: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  totalQuestions: number;
  answers: ExamSubmissionAnswerItem[];
  exitAttemptCount?: number;
  submittedAt?: unknown;
}

export interface StudentExamSession {
  assignmentId: string;
  rombelId: string;
  rombelName: string;
  quizId: string;
  quizTitle: string;
  subject: string;
  gradeLevel: string;
  studentId: string;
  studentName: string;
  singleAttempt: boolean;
  totalMaxScore: number;
  durationMinutes?: number;
  questions: PublicExamQuestion[];
}

export interface StudentExamGradedQuestionResult {
  questionId: string;
  number: number;
  question: string;
  userAnswer: string;
  isCorrect: boolean;
  earnedScore: number;
  maxScore: number;
  correctAnswer: string;
  explanation: string;
}

export interface StudentExamSubmitResult {
  submissionId: string;
  assignmentId: string;
  rombelName: string;
  quizTitle: string;
  studentName: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  totalQuestions: number;
  results: StudentExamGradedQuestionResult[];
}

export interface InitiatorProfileInfo {
  appName: string;
  appDescription: string;
  appUsageNote: string;
  initiatorName: string;
  initiatorRole: string;
  institution: string;
  city: string;
  bio: string;
  contactInfo: string;
  photoDataUrl: string;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: unknown;
}

// =========================================================
// Simulasi Ujian & Tes Kemampuan Akademik (TKA) Khusus Kelas 6
// =========================================================

export type TkaPackageType = 'simulasi_ujian' | 'tka';
export type TkaPackageStatus = 'draft' | 'aktif' | 'arsip';
export type TkaPinMode = 'class' | 'per_student';
export type TkaQuestionType =
  | 'pg'
  | 'pg_kompleks'
  | 'benar_salah'
  | 'isian_singkat';

export interface TkaQuestion {
  id: string;
  mapel: string;
  kompetensi: string;
  stimulus: string;
  pertanyaan: string;
  tipe: TkaQuestionType;
  opsi: string[];
  /** PG: 'A'..'D' atau teks opsi; PG Kompleks: 'A,C'; Benar/Salah: 'Benar'|'Salah'; Isian: teks (dipisah '|' untuk sinonim) */
  kunci: string;
  bobot: number;
  pembahasan: string;
  tingkatKesulitan?: QuizDifficulty;
}

export interface TkaStudentPinEntry {
  studentName: string;
  pin: string; // Hanya dipakai untuk pengelolaan guru; di Firestore publik disimpan hash
  pinHash?: string;
}

export interface TkaRosterStudent {
  id: string;
  ownerUid: string;
  schoolName?: string;
  studentName: string;
  pin: string; // Hanya disimpan lokal di perangkat guru; Firestore menyimpan pinHash
  pinHash?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TkaPackage {
  id: string;
  ownerUid: string;
  ownerName: string;
  schoolName?: string;
  judul: string;
  jenis: TkaPackageType;
  durasiMenit: number;
  tanggalAktif: string; // Format YYYY-MM-DD
  acakSoal: boolean;
  tampilkanPembahasan: boolean;
  status: TkaPackageStatus;
  pinMode: TkaPinMode;
  classPin?: string; // Tersimpan di perangkat guru / lokal untuk memudahkan pengelolaan
  classPinHash: string;
  studentPins: TkaStudentPinEntry[];
  questions: TkaQuestion[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TkaQuestionScoreDetail {
  questionId: string;
  mapel: string;
  kompetensi: string;
  pertanyaan: string;
  tipe: TkaQuestionType;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  earnedScore: number;
  maxScore: number;
  pembahasan: string;
}

export interface TkaSubjectBreakdown {
  key: string;
  label: string;
  correctCount: number;
  totalQuestions: number;
  earnedScore: number;
  maxScore: number;
  percentage: number;
}

export interface TkaSubmission {
  id: string;
  packageId: string;
  packageTitle: string;
  packageType: TkaPackageType;
  ownerUid: string;
  schoolName?: string;
  studentName: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
  status: 'selesai' | 'waktu_habis';
  subjectBreakdown: TkaSubjectBreakdown[];
  competencyBreakdown: TkaSubjectBreakdown[];
  questionResults: TkaQuestionScoreDetail[];
  submittedAtMs: number;
}

export interface TkaExamDraft {
  packageId: string;
  studentName: string;
  startTimeMs: number;
  endTimeMs: number;
  questionOrder: string[];
  answers: Record<string, string>;
  flaggedIds: string[];
  updatedAtMs: number;
}

