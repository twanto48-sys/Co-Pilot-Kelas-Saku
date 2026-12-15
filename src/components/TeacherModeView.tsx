import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  Lightbulb,
  ListChecks,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PRESET_MATERI_GURU } from '../data/kelasSakuPresets';
import {
  analyzeClassMisconceptions,
  generateStructuredQuiz,
  KelasSakuApiError,
  readFileAsAttachment,
} from '../services/kelasSakuApi';
import type {
  GuruStudioTab,
  MateriGuru,
  MisconceptionAnalysisResult,
  QuizGenerationResult,
  QuizQuestionType,
  StudentErrorLog,
} from '../types/kelasSaku';

interface TeacherModeViewProps {
  materi: MateriGuru;
  onChangeMateri: (next: MateriGuru) => void;
  onPublishMateri?: () => Promise<void>;
  onSavePersonalDraft?: () => Promise<void>;
  isPublishingMateri?: boolean;
  publishNotice?: string | null;
  activeTeacherName?: string;
  activeTeacherClass?: string;
  studentLogs: StudentErrorLog[];
  onAddLog: (log: Omit<StudentErrorLog, 'id' | 'recordedAt' | 'source'>) => void;
  onRemoveLog: (id: string) => void;
}

export function TeacherModeView({
  materi,
  onChangeMateri,
  onPublishMateri,
  onSavePersonalDraft,
  isPublishingMateri = false,
  publishNotice,
  activeTeacherName,
  activeTeacherClass,
  studentLogs,
  onAddLog,
  onRemoveLog,
}: TeacherModeViewProps) {
  const [activeTab, setActiveTab] = useState<GuruStudioTab>('miskonsepsi');

  // Misconception state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] =
    useState<MisconceptionAnalysisResult | null>(null);
  const [showAnalysisJson, setShowAnalysisJson] = useState(false);

  // Add manual log state
  const [showAddLog, setShowAddLog] = useState(false);
  const [logName, setLogName] = useState('');
  const [logQuestion, setLogQuestion] = useState('');
  const [logAttempt, setLogAttempt] = useState('');
  const [logErrorNote, setLogErrorNote] = useState('');

  // Quiz state
  const [quizType, setQuizType] = useState<QuizQuestionType>('Pilihan Ganda');
  const [countPerDifficulty, setCountPerDifficulty] = useState<number>(1);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizResult, setQuizResult] = useState<QuizGenerationResult | null>(null);
  const [showQuizAnswers, setShowQuizAnswers] = useState(true);
  const [showQuizJson, setShowQuizJson] = useState(false);
  const [copiedQuiz, setCopiedQuiz] = useState(false);

  const materiFileRef = useRef<HTMLInputElement>(null);

  const handleMateriAttachment = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const att = await readFileAsAttachment(file);
      onChangeMateri({ ...materi, attachment: att });
    } catch (err) {
      setQuizError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal membaca lampiran materi.'
      );
    } finally {
      if (materiFileRef.current) materiFileRef.current.value = '';
    }
  };

  const handleRunMisconceptionAnalysis = async () => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const result = await analyzeClassMisconceptions({
        materiGuru: materi.content,
        materiTitle: materi.title,
        studentLogs,
      });
      setAnalysisResult(result);
    } catch (err) {
      setAnalysisError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal menganalisis log miskonsepsi kelas.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRunQuizGeneration = async () => {
    setIsGeneratingQuiz(true);
    setQuizError(null);
    setCopiedQuiz(false);
    try {
      const result = await generateStructuredQuiz({
        materiGuru: materi.content,
        materiTitle: materi.title,
        materiAttachment: materi.attachment,
        questionType: quizType,
        countPerDifficulty,
      });
      setQuizResult(result);
    } catch (err) {
      setQuizError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal menghasilkan kuis terstruktur.'
      );
    } finally {
      setIsGeneratingQuiz(false);
    }
  };

  const handleAddManualLog = (e: FormEvent) => {
    e.preventDefault();
    if (!logQuestion.trim()) return;
    onAddLog({
      studentName: logName.trim() || 'Siswa SD',
      question: logQuestion.trim(),
      studentAttempt: logAttempt.trim() || '-',
      errorNote: logErrorNote.trim() || 'Perlu peninjauan konsep',
    });
    setLogName('');
    setLogQuestion('');
    setLogAttempt('');
    setLogErrorNote('');
    setShowAddLog(false);
  };

  const handleCopyQuiz = async () => {
    if (!quizResult) return;
    const text = [
      quizResult.quizTitle,
      '',
      ...quizResult.questions.map((q) => {
        const lines = [`${q.number}. [${q.difficulty} · ${q.type}] ${q.question}`];
        if (q.options?.length) lines.push(...q.options);
        if (showQuizAnswers) {
          lines.push(`Kunci: ${q.answerKey}`);
          lines.push(`Pembahasan: ${q.explanation}`);
        }
        return lines.join('\n');
      }),
    ].join('\n\n');

    await navigator.clipboard.writeText(text);
    setCopiedQuiz(true);
    setTimeout(() => setCopiedQuiz(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: [MATERI_GURU] & Document Upload */}
      <aside className="space-y-4 lg:col-span-5">
        <section className="rounded-2xl border border-[#E4E4DF] bg-white p-5 space-y-4">
          {activeTeacherName && (
            <div className="rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3.5 py-2.5 text-xs text-[#334155]">
              <span className="font-semibold text-[#0F766E]">Ruang Kerja Pribadi:</span>{' '}
              {activeTeacherName} · {activeTeacherClass || 'Guru SD'}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0FDFA] text-[#0F766E]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#132A2E]">
                Sumber [MATERI_GURU] SD
              </h2>
              <p className="text-xs text-[#64748B]">
                Materi kelas SD untuk acuan Mode Siswa &amp; bahan kuis guru
              </p>
            </div>
          </div>

          {/* Preset selector */}
          <div>
            <span className="block text-xs font-medium text-[#475569]">
              Pilih contoh materi guru SD:
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PRESET_MATERI_GURU.map((preset) => {
                const active = materi.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeMateri({ ...preset, attachment: null })}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0F766E] text-white'
                        : 'border border-[#E4E4DF] bg-[#FAF9F6] text-[#475569] hover:border-[#0F766E]/40 hover:text-[#0F766E]'
                    }`}
                  >
                    {preset.subject} ({preset.gradeLevel})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="materi-title"
                className="block text-xs font-medium text-[#475569]"
              >
                Judul Topik SD
              </label>
              <input
                id="materi-title"
                type="text"
                value={materi.title}
                onChange={(e) =>
                  onChangeMateri({ ...materi, id: 'custom', title: e.target.value })
                }
                className="mt-1 w-full rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 py-2 text-sm text-[#132A2E] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="materi-grade"
                className="block text-xs font-medium text-[#475569]"
              >
                Mapel &amp; Kelas SD
              </label>
              <input
                id="materi-grade"
                type="text"
                value={`${materi.subject} · ${materi.gradeLevel}`}
                onChange={(e) => {
                  const [subj, grade] = e.target.value.split('·').map((s) => s.trim());
                  onChangeMateri({
                    ...materi,
                    subject: subj || 'Tematik SD',
                    gradeLevel: grade || 'Kelas SD',
                  });
                }}
                className="mt-1 w-full rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 py-2 text-sm text-[#132A2E] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="materi-content"
              className="block text-xs font-medium text-[#475569]"
            >
              Isi Ringkasan [MATERI_GURU]
            </label>
            <textarea
              id="materi-content"
              rows={9}
              value={materi.content}
              onChange={(e) =>
                onChangeMateri({ ...materi, id: 'custom', content: e.target.value })
              }
              placeholder="Tempel ringkasan materi SD, konsep penting, atau catatan belajar hari ini..."
              className="mt-1 w-full rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed text-[#132A2E] focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          {(onSavePersonalDraft || onPublishMateri) && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {onSavePersonalDraft && (
                  <button
                    type="button"
                    disabled={isPublishingMateri}
                    onClick={onSavePersonalDraft}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#334155] hover:border-[#0F766E]/40 hover:text-[#0F766E] disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <span>Simpan Draf Pribadi</span>
                  </button>
                )}

                {onPublishMateri && (
                  <button
                    type="button"
                    disabled={isPublishingMateri}
                    onClick={onPublishMateri}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#0F766E] bg-[#F0FDFA] px-3 py-2 text-xs font-medium text-[#0F766E] hover:bg-[#CCFBF1] disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {isPublishingMateri ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Terapkan ke Mode Siswa</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              {publishNotice && (
                <p className="text-xs font-medium text-[#0F766E]">{publishNotice}</p>
              )}
            </div>
          )}

          {/* PDF / Image Material Upload for Gemini 2.5 Flash */}
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#FAF9F6] p-3.5">
            <input
              ref={materiFileRef}
              type="file"
              accept="application/pdf,image/*"
              onChange={handleMateriAttachment}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#132A2E]">
                  Lampiran PDF atau Foto Catatan (Opsional)
                </p>
                <p className="text-[11px] text-[#64748B] truncate">
                  {materi.attachment
                    ? materi.attachment.name
                    : 'Gemini 2.5 Flash membaca PDF & foto tulisan tangan'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {materi.attachment && (
                  <button
                    type="button"
                    onClick={() => onChangeMateri({ ...materi, attachment: null })}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#B45309] hover:bg-[#FEF3C7] cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => materiFileRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DCE7E5] bg-white px-3 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] transition-colors cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unggah PDF/Foto</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </aside>

      {/* Right Column: Mode Guru Pedagogy Studio */}
      <section className="rounded-2xl border border-[#E4E4DF] bg-white lg:col-span-7 flex flex-col">
        {/* Studio Header & Tabs */}
        <div className="flex flex-col gap-3 border-b border-[#EFEFE9] bg-[#FAF9F6] p-5 rounded-t-2xl sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#132A2E]">
              Studio Pedagogi Guru
            </h2>
            <p className="text-xs text-[#64748B]">
              Output Terstruktur JSON Schema · Filter keamanan ketat
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Fitur Mode Guru"
            className="inline-flex rounded-xl border border-[#E4E4DF] bg-white p-1 self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'miskonsepsi'}
              onClick={() => setActiveTab('miskonsepsi')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'miskonsepsi'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#475569] hover:text-[#132A2E]'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Analisis Miskonsepsi</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'kuis'}
              onClick={() => setActiveTab('kuis')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'kuis'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#475569] hover:text-[#132A2E]'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pembuat Kuis Bertahap</span>
            </button>
          </div>
        </div>

        {/* Tab 1: Analisis Miskonsepsi */}
        {activeTab === 'miskonsepsi' && (
          <div className="p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#132A2E]">
                  Log Pertanyaan &amp; Kesalahan Siswa ({studentLogs.length})
                </h3>
                <p className="text-xs text-[#64748B]">
                  Pertanyaan dari Mode Siswa otomatis tercatat di daftar ini
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddLog((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tambah Log Kelas</span>
              </button>
            </div>

            {showAddLog && (
              <form
                onSubmit={handleAddManualLog}
                className="space-y-3 rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] p-4"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={logName}
                    onChange={(e) => setLogName(e.target.value)}
                    placeholder="Nama siswa (misal: Rafi)"
                    className="rounded-xl border border-[#DCE7E5] bg-white px-3 py-2 text-xs text-[#132A2E] focus:border-[#0F766E] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={logErrorNote}
                    onChange={(e) => setLogErrorNote(e.target.value)}
                    placeholder="Catatan kekeliruan singkat"
                    className="rounded-xl border border-[#DCE7E5] bg-white px-3 py-2 text-xs text-[#132A2E] focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={logQuestion}
                  onChange={(e) => setLogQuestion(e.target.value)}
                  placeholder="Soal atau pertanyaan siswa..."
                  className="w-full rounded-xl border border-[#DCE7E5] bg-white px-3 py-2 text-xs text-[#132A2E] focus:border-[#0F766E] focus:outline-none"
                />
                <input
                  type="text"
                  value={logAttempt}
                  onChange={(e) => setLogAttempt(e.target.value)}
                  placeholder="Langkah atau jawaban siswa..."
                  className="w-full rounded-xl border border-[#DCE7E5] bg-white px-3 py-2 text-xs text-[#132A2E] focus:border-[#0F766E] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddLog(false)}
                    className="rounded-lg px-3 py-1.5 text-xs text-[#64748B] hover:text-[#132A2E] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#115E59] cursor-pointer"
                  >
                    Simpan ke Log
                  </button>
                </div>
              </form>
            )}

            <ul className="max-h-56 overflow-y-auto divide-y divide-[#EFEFE9] rounded-xl border border-[#E4E4DF] bg-[#FCFBF8]">
              {studentLogs.map((log) => (
                <li key={log.id} className="flex items-start justify-between gap-3 p-3.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#132A2E]">
                      {log.studentName} ·{' '}
                      <span className="font-normal text-[#64748B]">
                        {log.source} · {log.recordedAt}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[#334155]">
                      <span className="font-medium">Pertanyaan:</span> {log.question}
                    </p>
                    {log.studentAttempt && log.studentAttempt !== '-' && (
                      <p className="mt-0.5 text-xs text-[#475569]">
                        <span className="font-medium">Langkah:</span> {log.studentAttempt}
                      </p>
                    )}
                    {log.errorNote && (
                      <p className="mt-0.5 text-xs text-[#B45309]">
                        Catatan: {log.errorNote}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveLog(log.id)}
                    title="Hapus log"
                    aria-label="Hapus log siswa"
                    className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-white hover:text-[#DC2626] cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>

            <button
              type="button"
              disabled={isAnalyzing || studentLogs.length === 0}
              onClick={handleRunMisconceptionAnalysis}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Menganalisis Pola Miskonsepsi...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Analisis Miskonsepsi Kelas</span>
                </>
              )}
            </button>

            {analysisError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
              >
                {analysisError}
              </div>
            )}

            {analysisResult && (
              <div className="space-y-4 border-t border-[#EFEFE9] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-[#132A2E]">
                    Ringkasan Pemahaman Kelas
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAnalysisJson((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{showAnalysisJson ? 'Tutup JSON' : 'Lihat JSON'}</span>
                  </button>
                </div>

                {showAnalysisJson ? (
                  <pre className="max-h-72 overflow-auto rounded-xl bg-[#132A2E] p-4 font-mono text-xs text-[#CCFBF1]">
                    {JSON.stringify(analysisResult, null, 2)}
                  </pre>
                ) : (
                  <>
                    <p className="text-sm leading-relaxed text-[#334155]">
                      {analysisResult.summaryOverview}
                    </p>

                    <div className="space-y-3">
                      {analysisResult.patterns.slice(0, 3).map((pattern, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-[#E4E4DF] bg-[#FAF9F6] p-4"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="font-display text-sm font-semibold text-[#132A2E]">
                              <span className="mr-1.5 font-mono text-xs text-[#B45309] tabular-nums">
                                0{idx + 1}.
                              </span>
                              {pattern.title}
                            </h4>
                            <span className="text-xs font-medium text-[#64748B]">
                              {pattern.frequencyNote}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#475569]">
                            {pattern.description}
                          </p>
                          <p className="mt-2 text-xs text-[#64748B]">
                            <span className="font-semibold text-[#92400E]">Contoh: </span>
                            {pattern.exampleError}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Saran Penjelasan Ulang (Analogi Sederhana) */}
                    <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4">
                      <div className="flex items-center gap-2 text-[#B45309]">
                        <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <h4 className="font-display text-sm font-semibold text-[#92400E]">
                          Analogi Penjelasan Ulang: {analysisResult.classAnalogy.title}
                        </h4>
                      </div>
                      <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#78350F]">
                        {analysisResult.classAnalogy.explanation}
                      </p>
                      <p className="mt-2 text-xs font-medium text-[#92400E]">
                        Tips kelas: {analysisResult.classAnalogy.classroomTip}
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Pembuat Kuis Bertahap */}
        {activeTab === 'kuis' && (
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quiz-type-select"
                  className="block text-xs font-medium text-[#475569]"
                >
                  Bentuk Soal
                </label>
                <select
                  id="quiz-type-select"
                  value={quizType}
                  onChange={(e) => setQuizType(e.target.value as QuizQuestionType)}
                  className="mt-1 w-full rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 py-2.5 text-sm font-medium text-[#132A2E] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  <option value="Pilihan Ganda">Pilihan Ganda</option>
                  <option value="Isian Singkat">Isian Singkat</option>
                  <option value="Campuran">Campuran (PG &amp; Isian)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="quiz-count-select"
                  className="block text-xs font-medium text-[#475569]"
                >
                  Jumlah Soal Bertahap
                </label>
                <select
                  id="quiz-count-select"
                  value={countPerDifficulty}
                  onChange={(e) => setCountPerDifficulty(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 py-2.5 text-sm font-medium text-[#132A2E] tabular-nums focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  <option value={1}>3 soal (1 Mudah · 1 Sedang · 1 Tantangan)</option>
                  <option value={2}>6 soal (2 Mudah · 2 Sedang · 2 Tantangan)</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={isGeneratingQuiz}
              onClick={handleRunQuizGeneration}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {isGeneratingQuiz ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Menyusun Kuis Terstruktur (JSON)...</span>
                </>
              ) : (
                <>
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  <span>Buat Kuis dari [MATERI_GURU]</span>
                </>
              )}
            </button>

            {quizError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
              >
                {quizError}
              </div>
            )}

            {quizResult && (
              <div className="space-y-4 border-t border-[#EFEFE9] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#132A2E]">
                      {quizResult.quizTitle}
                    </h3>
                    <p className="text-xs text-[#64748B] tabular-nums">
                      {quizResult.questions.length} soal terstruktur · Mudah → Tantangan
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowQuizAnswers((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer"
                    >
                      {showQuizAnswers ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Tutup Kunci</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Lihat Kunci</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowQuizJson((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#FAF9F6] cursor-pointer"
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{showQuizJson ? 'Tampilan Kartu' : 'Lihat JSON'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyQuiz}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7E5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:text-[#0F766E] cursor-pointer"
                    >
                      {copiedQuiz ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {showQuizJson ? (
                  <pre className="max-h-96 overflow-auto rounded-xl bg-[#132A2E] p-4 font-mono text-xs text-[#CCFBF1]">
                    {JSON.stringify(quizResult, null, 2)}
                  </pre>
                ) : (
                  <div className="space-y-3">
                    {quizResult.questions.map((q) => {
                      const diffTone =
                        q.difficulty === 'Tantangan'
                          ? 'text-[#B45309]'
                          : q.difficulty === 'Sedang'
                          ? 'text-[#0369A1]'
                          : 'text-[#0F766E]';

                      return (
                        <article
                          key={q.number}
                          className="rounded-xl border border-[#E4E4DF] bg-[#FCFBF8] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className={`font-semibold ${diffTone}`}>
                              Tingkat {q.difficulty} · {q.type}
                            </span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              Soal #{q.number}
                            </span>
                          </div>

                          <p className="mt-2 text-sm font-medium leading-relaxed text-[#132A2E]">
                            {q.question}
                          </p>

                          {q.options && q.options.length > 0 && (
                            <ul className="mt-2.5 space-y-1 pl-1 text-xs sm:text-sm text-[#334155]">
                              {q.options.map((opt, idx) => (
                                <li key={idx}>{opt}</li>
                              ))}
                            </ul>
                          )}

                          {showQuizAnswers && (
                            <div className="mt-3 rounded-xl bg-white border border-[#EFEFE9] px-3.5 py-2.5 text-xs">
                              <p className="font-semibold text-[#0F766E]">
                                Kunci: {q.answerKey}
                              </p>
                              <p className="mt-1 text-[#475569]">{q.explanation}</p>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
