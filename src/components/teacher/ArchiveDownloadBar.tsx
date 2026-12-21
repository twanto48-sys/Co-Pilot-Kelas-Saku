import { useState } from 'react';
import {
  Check,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
} from 'lucide-react';
import { auth } from '../../firebase';
import { cleanupOrphanedAndExpiredExamData } from '../../services/accessService';
import { deleteExamAssignmentApi } from '../../services/kelasSakuApi';
import type { Rombel, TeacherSavedMaterial } from '../../types/kelasSaku';
import {
  buildArchiveCsv,
  buildArchiveDocumentHtml,
  buildArchiveFilename,
  collectArchiveMaterials,
  triggerArchiveDownload,
  type ArchiveExportFormat,
} from '../../utils/archiveExport';

interface ArchiveDownloadBarProps {
  activeUserUid?: string;
  activeTeacherName?: string;
  isInisiator: boolean;
  publishedRombels: Rombel[];
  savedMaterials: TeacherSavedMaterial[];
}

export function ArchiveDownloadBar({
  activeUserUid,
  activeTeacherName,
  isInisiator,
  publishedRombels,
  savedMaterials,
}: ArchiveDownloadBarProps) {
  const [selectedScope, setSelectedScope] = useState<string>('ALL');
  const [downloadingFormat, setDownloadingFormat] =
    useState<ArchiveExportFormat | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const effectiveScope =
    selectedScope === 'ALL' || publishedRombels.some((r) => r.id === selectedScope)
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

      const scopedRombels =
        effectiveScope === 'ALL'
          ? publishedRombels
          : publishedRombels.filter((r) => r.id === effectiveScope);

      const scopedRombelIdSet = new Set(scopedRombels.map((r) => r.id));

      const scopedAssignments =
        effectiveScope === 'ALL'
          ? allAssignments
          : allAssignments.filter((a) => scopedRombelIdSet.has(a.rombelId));

      const publishedQuizIdSet = new Set(scopedAssignments.map((a) => a.quizId));
      const scopedQuizzes = allQuizzes.filter((q) => publishedQuizIdSet.has(q.id));

      const scopedSubmissions = (
        effectiveScope === 'ALL'
          ? allSubmissions
          : allSubmissions.filter((s) => scopedRombelIdSet.has(s.rombelId))
      )
        .slice()
        .sort((a, b) => {
          const cmpClass = a.rombelName.localeCompare(b.rombelName, 'id');
          if (cmpClass !== 0) return cmpClass;
          const cmpQuiz = a.quizTitle.localeCompare(b.quizTitle, 'id');
          if (cmpQuiz !== 0) return cmpQuiz;
          return a.studentName.localeCompare(b.studentName, 'id');
        });

      const materials = collectArchiveMaterials({
        rombels: scopedRombels,
        savedMaterials,
        includeAllSavedMaterials: effectiveScope === 'ALL',
      });

      const schoolScopeLabel =
        effectiveScope === 'ALL'
          ? 'Semua Kelas Diterbitkan'
          : scopedRombels[0]?.name || 'Kelas Terpilih';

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
            Gabungan Materi terbit, Kelas &amp; daftar siswa, Kuis beserta kunci jawaban, serta Rekap <strong>Nama &amp; Nilai Siswa</strong> dalam satu file.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center shrink-0">
          <select
            aria-label="Pilih cakupan kelas untuk diunduh"
            value={effectiveScope}
            disabled={Boolean(downloadingFormat)}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] focus:border-[#334155] focus:bg-white focus:outline-none disabled:opacity-60"
          >
            <option value="ALL">Semua Arsip ({publishedRombels.length} kelas terbit)</option>
            {publishedRombels.map((rombel) => (
              <option key={rombel.id} value={rombel.id}>
                Kelas: {rombel.name} ({rombel.students.length} siswa)
              </option>
            ))}
          </select>

          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center">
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
