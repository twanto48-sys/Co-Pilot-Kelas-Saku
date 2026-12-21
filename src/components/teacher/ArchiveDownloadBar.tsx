import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
} from 'lucide-react';
import { auth } from '../../firebase';
import {
  cleanupOrphanedAndExpiredExamData,
  listExamAssignments,
} from '../../services/accessService';
import { deleteExamAssignmentApi } from '../../services/kelasSakuApi';
import type {
  ExamAssignmentRecord,
  Rombel,
  TeacherSavedMaterial,
} from '../../types/kelasSaku';
import {
  buildArchiveCsv,
  buildArchiveDocumentHtml,
  buildArchiveFilename,
  collectArchiveMaterials,
  triggerArchiveDownload,
  type ArchiveExportFormat,
} from '../../utils/archiveExport';
import {
  normalizeSubjectKey,
  scoreQuizTitleAgainstMaterial,
} from '../../utils/quizMaterialMatch';

interface ArchiveDownloadBarProps {
  activeUserUid?: string;
  activeTeacherName?: string;
  isInisiator: boolean;
  publishedRombels: Rombel[];
  savedMaterials: TeacherSavedMaterial[];
}

function shortenLabel(text: string, maxLen = 36): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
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

export function ArchiveDownloadBar({
  activeUserUid,
  activeTeacherName,
  isInisiator,
  publishedRombels,
  savedMaterials,
}: ArchiveDownloadBarProps) {
  const [selectedScope, setSelectedScope] = useState<string>('ALL');
  const [availableAssignments, setAvailableAssignments] = useState<
    ExamAssignmentRecord[]
  >([]);
  const [downloadingFormat, setDownloadingFormat] =
    useState<ArchiveExportFormat | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rombelIdsKey = publishedRombels.map((r) => r.id).join('|');

  useEffect(() => {
    if (!activeUserUid) {
      setAvailableAssignments([]);
      return;
    }
    let cancelled = false;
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
      });
    return () => {
      cancelled = true;
    };
  }, [activeUserUid, isInisiator, rombelIdsKey]);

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

  const handleDownload = async (format: ArchiveExportFormat) => {
    if (!activeUserUid || downloadingFormat) return;
    setDownloadingFormat(format);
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
      let schoolScopeLabel = 'Semua Kelas Diterbitkan';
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
        const details = [firstMat && `Materi: ${firstMat}`, firstQuiz && `Kuis: ${firstQuiz}`]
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
      };

      const filename = buildArchiveFilename(schoolScopeLabel, format);
      if (format === 'doc') {
        const htmlDoc = `\uFEFF${buildArchiveDocumentHtml(payload, true)}`;
        triggerArchiveDownload(
          htmlDoc,
          filename,
          'application/msword;charset=utf-8'
        );
      } else if (format === 'pdf') {
        const { downloadArchivePdf } = await import('../../utils/archivePdf');
        await downloadArchivePdf(payload, filename);
      } else if (format === 'html') {
        const htmlPage = buildArchiveDocumentHtml(payload, false);
        triggerArchiveDownload(htmlPage, filename, 'text/html;charset=utf-8');
      } else {
        const csvContent = buildArchiveCsv(payload);
        triggerArchiveDownload(csvContent, filename, 'text/csv;charset=utf-8');
      }

      setNotice(
        `Berhasil mengunduh 1 file "${filename}" (${materials.length} materi, ${scopedRombels.length} kelas, ${scopedAssignments.length} kuis, ${scopedSubmissions.length} nilai siswa).`
      );
    } catch {
      setError(
        'Gagal menyiapkan file arsip. Periksa koneksi internet Anda lalu coba lagi.'
      );
    } finally {
      setDownloadingFormat(null);
    }
  };

  return (
    <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 sm:p-4 shadow-xs space-y-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#334155] text-white">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h3 className="font-display text-sm font-bold text-[#0F2942]">
              Unduh Arsip Lengkap (1 File)
            </h3>
          </div>
          <p className="text-[11px] text-[#475569] leading-snug">
            Gabungan Materi terbit, Kelas &amp; daftar siswa, Kuis beserta kunci jawaban, serta Rekap <strong>Nama, Nilai &amp; Percobaan Keluar Siswa</strong> dalam satu file.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center min-w-0">
          <select
            aria-label="Pilih cakupan kelas, materi, atau kuis untuk diunduh"
            value={effectiveScope}
            disabled={Boolean(downloadingFormat)}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="min-h-[42px] w-full sm:w-auto sm:max-w-[380px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] focus:border-[#334155] focus:bg-white focus:outline-none disabled:opacity-60"
          >
            <option value="ALL">
              Semua Arsip ({publishedRombels.length} kelas · {availableAssignments.length} kuis)
            </option>

            {publishedRombels.length > 0 && (
              <optgroup label="Per Kelas (beserta Materi & Kuis)">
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
              <optgroup label="Per Materi & Kuis Spesifik">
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

          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center shrink-0">
            <button
              type="button"
              disabled={!activeUserUid || Boolean(downloadingFormat)}
              onClick={() => void handleDownload('doc')}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D8E] px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold text-white hover:bg-[#163E73] disabled:opacity-60 cursor-pointer transition-colors"
            >
              {downloadingFormat === 'doc' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">Word (.doc)</span>
            </button>

            <button
              type="button"
              disabled={!activeUserUid || Boolean(downloadingFormat)}
              onClick={() => void handleDownload('pdf')}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold text-white hover:bg-[#0D9488] disabled:opacity-60 cursor-pointer transition-colors"
            >
              {downloadingFormat === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <FileDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">Download PDF</span>
            </button>

            <button
              type="button"
              disabled={!activeUserUid || Boolean(downloadingFormat)}
              onClick={() => void handleDownload('csv')}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-60 cursor-pointer transition-colors"
            >
              {downloadingFormat === 'csv' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">Excel (.csv)</span>
            </button>
          </div>
        </div>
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
    </div>
  );
}
