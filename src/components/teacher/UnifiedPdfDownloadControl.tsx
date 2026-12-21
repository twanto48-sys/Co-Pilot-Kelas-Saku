import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileDown,
  Loader2,
  X,
} from 'lucide-react';
import { auth } from '../../firebase';
import {
  cleanupOrphanedAndExpiredExamData,
  listExamAssignments,
  listRombelStudentLogs,
} from '../../services/accessService';
import { deleteExamAssignmentApi } from '../../services/kelasSakuApi';
import type {
  ExamAssignmentRecord,
  Rombel,
  StudentErrorLog,
  TeacherSavedMaterial,
} from '../../types/kelasSaku';
import {
  buildArchiveFilename,
  collectArchiveMaterials,
  type StudentQuestionArchiveItem,
} from '../../utils/archiveExport';
import {
  normalizeMatchText,
  normalizeSubjectKey,
  scoreQuizTitleAgainstMaterial,
} from '../../utils/quizMaterialMatch';

interface UnifiedPdfDownloadControlProps {
  activeUserUid?: string;
  activeTeacherName?: string;
  isInisiator: boolean;
  publishedRombels: Rombel[];
  savedMaterials: TeacherSavedMaterial[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  mode: 'button' | 'panel';
  selectedScope: string;
  onChangeScope: (nextScope: string) => void;
}

function shortenLabel(text: string, maxLen = 36): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function extractMaterialLabelFromLog(log: StudentErrorLog): string {
  const note = (log.errorNote || '').trim();
  if (/^pertanyaan materi:\s*/i.test(note)) {
    const cleaned = note.replace(/^pertanyaan materi:\s*/i, '').trim();
    if (cleaned) return cleaned;
  }
  return 'Materi Kelas';
}

function findMatchingMaterialTitleForAssignment(
  assignment: ExamAssignmentRecord,
  rombel: Rombel | undefined
): string {
  if (!rombel || !Array.isArray(rombel.materials) || rombel.materials.length === 0) {
    return rombel?.materialTitle && rombel.materialTitle.trim()
      ? rombel.materialTitle.trim()
      : '';
  }

  const targetSubject = normalizeSubjectKey(assignment.subject);
  let bestTitle = '';
  let bestScore = -1;

  for (const mat of rombel.materials) {
    const titleScore = scoreQuizTitleAgainstMaterial(assignment.quizTitle, mat.title);
    const subjectBonus = normalizeSubjectKey(mat.subject) === targetSubject ? 5 : 0;
    const totalScore = titleScore + subjectBonus;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestTitle = mat.title;
    }
  }

  return bestTitle;
}

function doesLogMatchMaterial(log: StudentErrorLog, materialTitle: string): boolean {
  if (!materialTitle.trim()) return true;
  const label = extractMaterialLabelFromLog(log);
  const normLabel = normalizeMatchText(label);
  const normMat = normalizeMatchText(materialTitle);
  if (!normLabel || !normMat) return true;
  if (normLabel.includes(normMat) || normMat.includes(normLabel)) return true;
  return scoreQuizTitleAgainstMaterial(label, materialTitle) >= 1;
}

export function UnifiedPdfDownloadButton({
  isOpen,
  onToggleOpen,
  disabled,
}: {
  isOpen: boolean;
  onToggleOpen: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={isOpen}
      onClick={onToggleOpen}
      className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
        isOpen
          ? 'border-[#0F766E] bg-[#0F766E] text-white shadow-xs'
          : 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#CCFBF1]'
      }`}
    >
      <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Download PDF</span>
      {isOpen ? (
        <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
    </button>
  );
}

export function UnifiedPdfDownloadPanel({
  activeUserUid,
  activeTeacherName,
  isInisiator,
  publishedRombels,
  savedMaterials,
  isOpen,
  onClose,
  selectedScope,
  onChangeScope,
}: Omit<UnifiedPdfDownloadControlProps, 'mode' | 'onToggleOpen'>) {
  const [availableAssignments, setAvailableAssignments] = useState<
    ExamAssignmentRecord[]
  >([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rombelIdsKey = publishedRombels.map((r) => r.id).join('|');

  useEffect(() => {
    if (!isOpen || !activeUserUid) return;
    let cancelled = false;
    setIsLoadingOptions(true);
    void listExamAssignments(activeUserUid, isInisiator)
      .then((list) => {
        if (!cancelled) {
          setAvailableAssignments(list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailableAssignments([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingOptions(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeUserUid, isInisiator, rombelIdsKey]);

  const rombelById = useMemo(() => {
    const map = new Map<string, Rombel>();
    for (const r of publishedRombels) {
      map.set(r.id, r);
    }
    return map;
  }, [publishedRombels]);

  const assignmentsByRombelId = useMemo(() => {
    const map = new Map<string, ExamAssignmentRecord[]>();
    for (const a of availableAssignments) {
      const list = map.get(a.rombelId) || [];
      list.push(a);
      map.set(a.rombelId, list);
    }
    return map;
  }, [availableAssignments]);

  const validScopeValues = useMemo(() => {
    const set = new Set<string>(['ALL']);
    for (const r of publishedRombels) {
      set.add(`rombel:${r.id}`);
    }
    for (const a of availableAssignments) {
      set.add(`assignment:${a.assignmentId}`);
    }
    return set;
  }, [publishedRombels, availableAssignments]);

  const effectiveScope = validScopeValues.has(selectedScope)
    ? selectedScope
    : 'ALL';

  const previewInfo = useMemo(() => {
    if (effectiveScope.startsWith('assignment:')) {
      const targetId = effectiveScope.slice('assignment:'.length);
      const assignment = availableAssignments.find(
        (a) => a.assignmentId === targetId
      );
      if (assignment) {
        const rombel = rombelById.get(assignment.rombelId);
        const matchedMat = findMatchingMaterialTitleForAssignment(
          assignment,
          rombel
        );
        return {
          scopeTitle: `${assignment.rombelName} — ${assignment.quizTitle}`,
          materiText: matchedMat || 'Materi sesuai kelas terpilih',
          kelasText: `${assignment.rombelName} (${rombel?.students.length ?? 0} siswa)`,
          kuisText: `${assignment.quizTitle} & nilai siswa (${assignment.questionCount} soal)`,
          miskonsepsiText: matchedMat
            ? `Pertanyaan siswa dari materi "${matchedMat}"`
            : `Pertanyaan siswa kelas ${assignment.rombelName}`,
        };
      }
    }

    if (effectiveScope.startsWith('rombel:')) {
      const targetId = effectiveScope.slice('rombel:'.length);
      const rombel = rombelById.get(targetId);
      if (rombel) {
        const matTitles = Array.from(
          new Set(
            (rombel.materials || []).map((m) => m.title.trim()).filter(Boolean)
          )
        );
        if (matTitles.length === 0 && rombel.materialTitle?.trim()) {
          matTitles.push(rombel.materialTitle.trim());
        }
        const rombelQuizzes = assignmentsByRombelId.get(rombel.id) || [];
        return {
          scopeTitle: `Kelas ${rombel.name}`,
          materiText:
            matTitles.length > 0
              ? matTitles.join(', ')
              : 'Belum ada materi terbit di kelas ini',
          kelasText: `${rombel.name} (${rombel.students.length} siswa)`,
          kuisText:
            rombelQuizzes.length > 0
              ? rombelQuizzes.map((q) => q.quizTitle).join(', ')
              : 'Belum ada kuis terbit di kelas ini',
          miskonsepsiText: `Seluruh pertanyaan siswa kelas ${rombel.name}`,
        };
      }
    }

    return {
      scopeTitle: 'Semua Data Terbit',
      materiText: `${
        publishedRombels.reduce(
          (sum, r) => sum + (r.materials?.length || (r.materialTitle?.trim() ? 1 : 0)),
          0
        ) + savedMaterials.length > 0
          ? 'Seluruh materi yang diterbitkan'
          : 'Belum ada materi terbit'
      }`,
      kelasText: `${publishedRombels.length} kelas terbit`,
      kuisText: `${availableAssignments.length} kuis terbit & seluruh nilai siswa`,
      miskonsepsiText: `Seluruh pertanyaan siswa dari materi terbit`,
    };
  }, [
    effectiveScope,
    availableAssignments,
    rombelById,
    assignmentsByRombelId,
    publishedRombels,
    savedMaterials.length,
  ]);

  if (!isOpen) return null;

  const hasMultipleChoices =
    publishedRombels.length + availableAssignments.length >= 2;

  const handleDownloadPdf = async () => {
    if (!activeUserUid || isDownloading) return;
    setIsDownloading(true);
    setNotice(null);
    setError(null);

    try {
      const currentUser = auth.currentUser;
      const {
        activeQuizzes: allQuizzes,
        activeAssignments: allAssignments,
        activeSubmissions: allSubmissions,
      } = await cleanupOrphanedAndExpiredExamData({
        ownerUid: activeUserUid,
        isInisiator,
        deleteAssignmentFn: currentUser
          ? async (assignmentId) => {
              const idToken = await currentUser.getIdToken();
              await deleteExamAssignmentApi(idToken, assignmentId);
            }
          : undefined,
      });

      setAvailableAssignments(allAssignments);

      const isAssignmentScope = effectiveScope.startsWith('assignment:');
      const isRombelScope = effectiveScope.startsWith('rombel:');
      const targetId = isAssignmentScope
        ? effectiveScope.slice('assignment:'.length)
        : isRombelScope
        ? effectiveScope.slice('rombel:'.length)
        : '';

      let scopedRombels = publishedRombels;
      let scopedAssignments = allAssignments;
      let scopedSubmissions = allSubmissions;
      let schoolScopeLabel = 'Semua Data Terbit';
      let matchedMaterialFilter = '';
      let materials = collectArchiveMaterials({
        rombels: publishedRombels,
        savedMaterials,
        includeAllSavedMaterials: true,
      });

      if (isRombelScope) {
        scopedRombels = publishedRombels.filter((r) => r.id === targetId);
        const rombelIdSet = new Set(scopedRombels.map((r) => r.id));
        scopedAssignments = allAssignments.filter((a) =>
          rombelIdSet.has(a.rombelId)
        );
        scopedSubmissions = allSubmissions.filter((s) =>
          rombelIdSet.has(s.rombelId)
        );
        materials = collectArchiveMaterials({
          rombels: scopedRombels,
          savedMaterials,
          includeAllSavedMaterials: false,
        });
        const targetRombel = scopedRombels[0];
        const firstMat = materials[0]?.title || '';
        const firstQuiz = scopedAssignments[0]?.quizTitle || '';
        const details = [
          firstMat && `Materi: ${firstMat}`,
          firstQuiz && `Kuis: ${firstQuiz}`,
        ]
          .filter(Boolean)
          .join(' - ');
        schoolScopeLabel = targetRombel
          ? `${targetRombel.name}${details ? ` (${details})` : ''}`
          : 'Kelas Terpilih';
      } else if (isAssignmentScope) {
        const targetAssignment = allAssignments.find(
          (a) => a.assignmentId === targetId
        );
        if (!targetAssignment) {
          setError(
            'Kuis yang dipilih sudah tidak tersedia atau telah terhapus otomatis.'
          );
          return;
        }
        scopedAssignments = [targetAssignment];
        scopedRombels = publishedRombels.filter(
          (r) => r.id === targetAssignment.rombelId
        );
        scopedSubmissions = allSubmissions.filter(
          (s) => s.assignmentId === targetAssignment.assignmentId
        );

        const targetRombel = scopedRombels[0];
        const matchedTitle = findMatchingMaterialTitleForAssignment(
          targetAssignment,
          targetRombel
        );
        matchedMaterialFilter = matchedTitle;

        const allRombelMaterials = collectArchiveMaterials({
          rombels: scopedRombels,
          savedMaterials,
          includeAllSavedMaterials: false,
        });
        const matchedOnly = matchedTitle
          ? allRombelMaterials.filter(
              (m) => m.title.trim().toLowerCase() === matchedTitle.trim().toLowerCase()
            )
          : [];
        materials = matchedOnly.length > 0 ? matchedOnly : allRombelMaterials;

        schoolScopeLabel = `${targetAssignment.rombelName} - ${targetAssignment.quizTitle}${
          matchedTitle ? ` (${matchedTitle})` : ''
        }`;
      }

      const publishedQuizIdSet = new Set(scopedAssignments.map((a) => a.quizId));
      const scopedQuizzes = allQuizzes.filter((q) => publishedQuizIdSet.has(q.id));

      scopedSubmissions = scopedSubmissions.slice().sort((a, b) => {
        const cmpClass = a.rombelName.localeCompare(b.rombelName, 'id');
        if (cmpClass !== 0) return cmpClass;
        const cmpQuiz = a.quizTitle.localeCompare(b.quizTitle, 'id');
        if (cmpQuiz !== 0) return cmpQuiz;
        return a.studentName.localeCompare(b.studentName, 'id');
      });

      // Ambil pertanyaan siswa (Miskonsepsi Pertanyaan Siswa) untuk seluruh rombel dalam cakupan
      const logResults = await Promise.all(
        scopedRombels.map(async (rombel) => {
          const logs = await listRombelStudentLogs(rombel.id).catch(
            () => [] as StudentErrorLog[]
          );
          return logs
            .filter((log) => log.source === 'Sesi Siswa')
            .filter((log) =>
              matchedMaterialFilter
                ? doesLogMatchMaterial(log, matchedMaterialFilter)
                : true
            )
            .map(
              (log): StudentQuestionArchiveItem => ({
                studentName: log.studentName,
                rombelName: log.rombelName || rombel.name,
                materialLabel: extractMaterialLabelFromLog(log),
                question: log.question,
                recordedAt: log.recordedAt,
              })
            );
        })
      );
      const studentQuestions = logResults.flat();

      const generatedAtLabel = new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      const payload = {
        schoolScopeLabel,
        teacherName: activeTeacherName || 'Guru SD',
        generatedAtLabel: `${generatedAtLabel} WIB`,
        materials,
        rombels: scopedRombels,
        quizzes: scopedQuizzes,
        assignments: scopedAssignments,
        submissions: scopedSubmissions,
        studentQuestions,
      };

      const filename = buildArchiveFilename(schoolScopeLabel, 'pdf');
      const { downloadArchivePdf } = await import('../../utils/archivePdf');
      await downloadArchivePdf(payload, filename);

      setNotice(
        `Berhasil mengunduh "${filename}" (${materials.length} materi, ${scopedRombels.length} kelas, ${scopedAssignments.length} kuis, ${scopedSubmissions.length} nilai siswa, ${studentQuestions.length} pertanyaan miskonsepsi).`
      );
    } catch {
      setError(
        'Gagal menyiapkan file PDF lengkap. Periksa koneksi internet Anda lalu coba lagi.'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <section
      aria-label="Download PDF lengkap arsip dan miskonsepsi"
      className="rounded-2xl border border-[#99F6E4] bg-white p-3.5 sm:p-4 shadow-xs space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <FileDown className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-sm font-bold text-[#0F2942]">
              Download PDF Lengkap (Arsip &amp; Miskonsepsi)
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-[#475569] leading-snug">
            Mencakup <strong>materi terbit</strong>, <strong>kelas terbit &amp; siswa</strong>,{' '}
            <strong>kuis &amp; kunci</strong>, <strong>nilai kuis siswa</strong>, serta{' '}
            <strong>miskonsepsi pertanyaan siswa</strong> dalam 1 file PDF.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel Download PDF"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F2942] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <select
          aria-label="Pilih cakupan materi, kelas, atau kuis untuk Download PDF"
          value={effectiveScope}
          disabled={isDownloading || isLoadingOptions}
          onChange={(e) => onChangeScope(e.target.value)}
          className="min-h-[42px] flex-1 min-w-0 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F2942] focus:border-[#0F766E] focus:bg-white focus:outline-none disabled:opacity-60"
        >
          <option value="ALL">
            Semua Data Terbit ({publishedRombels.length} kelas · {availableAssignments.length} kuis)
          </option>

          {publishedRombels.length > 0 && (
            <optgroup label="Pilih Per Kelas (beserta Materi & Kuis)">
              {publishedRombels.map((rombel) => {
                const matTitles = Array.from(
                  new Set(
                    (rombel.materials || [])
                      .map((m) => m.title.trim())
                      .filter(Boolean)
                  )
                );
                if (matTitles.length === 0 && rombel.materialTitle?.trim()) {
                  matTitles.push(rombel.materialTitle.trim());
                }
                const rombelQuizzes = assignmentsByRombelId.get(rombel.id) || [];
                const matText =
                  matTitles.length === 0
                    ? ''
                    : matTitles.length === 1
                    ? shortenLabel(matTitles[0], 30)
                    : `${shortenLabel(matTitles[0], 22)} +${matTitles.length - 1}`;
                const quizText =
                  rombelQuizzes.length === 0
                    ? ''
                    : rombelQuizzes.length === 1
                    ? shortenLabel(rombelQuizzes[0].quizTitle, 28)
                    : `${shortenLabel(rombelQuizzes[0].quizTitle, 20)} +${rombelQuizzes.length - 1}`;
                const extraParts = [
                  matText ? `Materi: ${matText}` : '',
                  quizText ? `Kuis: ${quizText}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <option key={`rombel-${rombel.id}`} value={`rombel:${rombel.id}`}>
                    Kelas: {rombel.name} ({rombel.students.length} siswa)
                    {extraParts ? ` — ${extraParts}` : ''}
                  </option>
                );
              })}
            </optgroup>
          )}

          {availableAssignments.length > 0 && (
            <optgroup label="Pilih Per Materi & Kuis Tertentu">
              {availableAssignments.map((assignment) => {
                const rombel = rombelById.get(assignment.rombelId);
                const studentCount = rombel?.students.length ?? 0;
                const matchedMat = findMatchingMaterialTitleForAssignment(
                  assignment,
                  rombel
                );
                return (
                  <option
                    key={`assignment-${assignment.assignmentId}`}
                    value={`assignment:${assignment.assignmentId}`}
                  >
                    {assignment.rombelName} ({studentCount} siswa) — Kuis:{' '}
                    {shortenLabel(assignment.quizTitle, 28)}
                    {matchedMat ? ` · Materi: ${shortenLabel(matchedMat, 26)}` : ''}
                  </option>
                );
              })}
            </optgroup>
          )}
        </select>

        <button
          type="button"
          disabled={!activeUserUid || isDownloading}
          onClick={() => void handleDownloadPdf()}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0D9488] disabled:opacity-60 cursor-pointer transition-colors"
        >
          {isDownloading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Menyiapkan PDF...</span>
            </>
          ) : (
            <>
              <FileDown className="h-4 w-4" aria-hidden="true" />
              <span>Unduh PDF Sekarang</span>
            </>
          )}
        </button>
      </div>

      {/* Keterangan jelas isi PDF yang akan diunduh */}
      <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/70 px-3.5 py-2.5 text-[11px] sm:text-xs text-[#0F2942] space-y-1">
        <p className="font-bold text-[#0F766E]">
          Keterangan isi PDF yang akan diunduh ({previewInfo.scopeTitle}):
        </p>
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-[#334155]">
          <li className="break-words">
            <strong className="text-[#0F2942]">Materi:</strong> {previewInfo.materiText}
          </li>
          <li className="break-words">
            <strong className="text-[#0F2942]">Kelas:</strong> {previewInfo.kelasText}
          </li>
          <li className="break-words">
            <strong className="text-[#0F2942]">Kuis &amp; Nilai:</strong> {previewInfo.kuisText}
          </li>
          <li className="break-words">
            <strong className="text-[#0F2942]">Miskonsepsi:</strong> {previewInfo.miskonsepsiText}
          </li>
        </ul>
        {hasMultipleChoices && (
          <p className="pt-0.5 text-[11px] text-[#475569]">
            Terdapat beberapa pilihan kelas/kuis — gunakan kolom pilihan di atas agar file PDF sesuai materi, kuis, nilai kuis, dan miskonsepsi yang ingin diunduh.
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]"
        >
          {error}
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-[#BCE3E0] bg-[#F0FDFA] px-3 py-2 text-xs font-medium text-[#0F766E]">
          <Check className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{notice}</span>
        </div>
      )}
    </section>
  );
}
