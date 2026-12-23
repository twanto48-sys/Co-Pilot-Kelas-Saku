import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  deleteTeacherMasterStudent,
  deleteTeacherMasterStudentsBatch,
  saveTeacherMasterStudentsBatch,
  updateTeacherMasterStudent,
} from '../../services/accessService';
import type { TeacherMasterStudent } from '../../types/kelasSaku';
import {
  downloadStudentTemplateCsv,
  normalizeStudentNameText,
  parseAndValidateStudentTemplate,
  validateSingleStudentEntry,
  type StudentTemplateEvaluation,
} from '../../utils/studentTemplate';

interface MasterStudentManagerProps {
  activeUserUid?: string;
  students: TeacherMasterStudent[];
  isLoading: boolean;
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onStudentsChange: (next: TeacherMasterStudent[]) => void;
}

function sortMasterStudents(list: TeacherMasterStudent[]): TeacherMasterStudent[] {
  return [...list].sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
}

export function MasterStudentToggleButton({
  count,
  isLoading,
  isOpen,
  onToggleOpen,
  disabled,
  isRequiredEmpty,
}: {
  count: number;
  isLoading: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  disabled?: boolean;
  isRequiredEmpty?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={isOpen}
      onClick={onToggleOpen}
      className={`inline-flex w-fit max-w-full min-h-[38px] items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-60 ${
        isOpen
          ? isRequiredEmpty
            ? 'border-[#B91C1C] bg-[#B91C1C] text-white shadow-xs'
            : 'border-[#1B4D8E] bg-[#1B4D8E] text-white shadow-xs'
          : isRequiredEmpty
          ? 'border-[#F59E0B] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
          : 'border-[#CFE2F3] bg-white text-[#0F2942] hover:bg-[#EFF6FF]'
      }`}
    >
      <Users
        className={`h-3.5 w-3.5 shrink-0 ${
          isOpen
            ? 'text-white'
            : isRequiredEmpty
            ? 'text-[#B45309]'
            : 'text-[#1B4D8E]'
        }`}
        aria-hidden="true"
      />
      <span className="text-xs font-bold whitespace-nowrap">Input Siswa</span>
      <span
        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums whitespace-nowrap ${
          isOpen
            ? 'bg-white/20 text-white'
            : isRequiredEmpty
            ? 'bg-[#FEE2E2] text-[#B91C1C]'
            : 'bg-[#E0F2FE] text-[#1B4D8E]'
        }`}
      >
        {isLoading ? '...' : isRequiredEmpty ? 'Wajib diisi' : `${count} siswa`}
      </span>
      {isOpen ? (
        <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 ${
            isRequiredEmpty ? 'text-[#92400E]' : 'text-[#4B647D]'
          }`}
          aria-hidden="true"
        />
      )}
    </button>
  );
}

export function MasterStudentManager({
  activeUserUid,
  students,
  isLoading,
  isOpen,
  onClose,
  onRefresh,
  onStudentsChange,
}: MasterStudentManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Direct add state
  const [manualInput, setManualInput] = useState('');
  const [saving, setSaving] = useState(false);

  // Feedback state
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Template import evaluation state
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importEvaluation, setImportEvaluation] =
    useState<StudentTemplateEvaluation | null>(null);

  // Search / edit state
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmClearFiltered, setConfirmClearFiltered] = useState(false);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.studentName.toLowerCase().includes(q));
  }, [students, searchQuery]);

  if (!isOpen) return null;

  const handleManualAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUserUid || saving) return;

    const rawTokens = manualInput
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (rawTokens.length === 0) {
      setError('Masukkan minimal satu nama siswa (bisa dipisah koma atau baris baru).');
      setNotice(null);
      return;
    }

    const existingSet = new Set(
      students.map((s) => normalizeStudentNameText(s.studentName).toLowerCase())
    );
    const seenBatch = new Set<string>();
    const validEntries: Array<{ studentName: string; classLabel: string }> = [];
    const invalidReasons: string[] = [];
    let duplicateCount = 0;

    for (const token of rawTokens) {
      const checked = validateSingleStudentEntry(token);
      if (!checked.ok) {
        invalidReasons.push(`"${token}": ${checked.reason}`);
        continue;
      }
      const key = checked.studentName.toLowerCase();
      if (existingSet.has(key) || seenBatch.has(key)) {
        duplicateCount += 1;
        continue;
      }
      seenBatch.add(key);
      validEntries.push({
        studentName: checked.studentName,
        classLabel: '',
      });
    }

    if (validEntries.length === 0) {
      const parts: string[] = [];
      if (duplicateCount > 0) {
        parts.push(`${duplicateCount} nama sudah terdaftar / duplikat`);
      }
      if (invalidReasons.length > 0) {
        parts.push(`perlu diperbaiki: ${invalidReasons.slice(0, 3).join('; ')}`);
      }
      setError(
        parts.length > 0
          ? `Tidak ada siswa baru yang ditambahkan (${parts.join(' · ')}).`
          : 'Tidak ada nama siswa valid untuk ditambahkan.'
      );
      setNotice(null);
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const created = await saveTeacherMasterStudentsBatch(activeUserUid, validEntries);
      onStudentsChange(sortMasterStudents([...students, ...created]));
      setManualInput('');
      const extraParts: string[] = [];
      if (duplicateCount > 0) extraParts.push(`${duplicateCount} duplikat dilewati`);
      if (invalidReasons.length > 0) {
        extraParts.push(`${invalidReasons.length} tidak valid dilewati`);
      }
      setNotice(
        `${created.length} nama siswa berhasil disimpan ke Data Siswa${
          extraParts.length > 0 ? ` (${extraParts.join(', ')})` : ''
        }.`
      );
      if (invalidReasons.length > 0) {
        setError(`Periksa baris yang dilewati: ${invalidReasons.slice(0, 4).join(' | ')}`);
      }
    } catch {
      setError('Gagal menyimpan nama siswa ke Data Siswa. Periksa koneksi lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadTemplate = () => {
    downloadStudentTemplateCsv();
    setNotice(
      'Template "template-input-siswa-sd.csv" diunduh. Isi kolom No dan Nama Lengkap Siswa, lalu unggah lewat tombol Import Template.'
    );
    setError(null);
  };

  const handleTemplateFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    setError(null);

    if (file.size > 1024 * 1024) {
      setError('Ukuran file terlalu besar (maksimal 1 MB). Gunakan file CSV/TXT sederhana.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      setError(
        'Format Excel (.xlsx/.xls) belum dapat dibaca langsung. Simpan terlebih dahulu sebagai CSV UTF-8 lalu unggah kembali.'
      );
      return;
    }

    try {
      const text = await file.text();
      const evaluation = parseAndValidateStudentTemplate(
        text,
        students.map((s) => s.studentName)
      );
      if (evaluation.totalDataRows === 0) {
        setImportFileName(null);
        setImportEvaluation(null);
        setError(
          `File "${file.name}" tidak memuat baris data siswa. Pastikan isi file mengikuti struktur template.`
        );
        return;
      }
      setImportFileName(file.name);
      setImportEvaluation(evaluation);
    } catch {
      setError('Gagal membaca file template. Pastikan file berformat CSV, TSV, atau TXT.');
    }
  };

  const handleConfirmImport = async () => {
    if (!activeUserUid || !importEvaluation || importEvaluation.validRows.length === 0) {
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const created = await saveTeacherMasterStudentsBatch(
        activeUserUid,
        importEvaluation.validRows.map((row) => ({
          studentName: row.studentName,
          classLabel: '',
        }))
      );
      onStudentsChange(sortMasterStudents([...students, ...created]));
      const skippedCount = importEvaluation.errorRows.length;
      setNotice(
        `${created.length} siswa dari "${importFileName || 'template'}" berhasil disimpan${
          skippedCount > 0 ? ` (${skippedCount} baris dilewati hasil evaluasi)` : ''
        }.`
      );
      setImportFileName(null);
      setImportEvaluation(null);
    } catch {
      setError('Gagal menyimpan hasil import ke Data Siswa. Coba ulangi beberapa saat lagi.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (student: TeacherMasterStudent) => {
    setEditingId(student.id);
    setEditName(student.studentName);
    setError(null);
    setNotice(null);
  };

  const handleSaveEdit = async (student: TeacherMasterStudent) => {
    if (!activeUserUid || saving) return;
    const checked = validateSingleStudentEntry(editName);
    if (!checked.ok) {
      setError(checked.reason);
      return;
    }
    const lowerNext = checked.studentName.toLowerCase();
    const isDuplicate = students.some(
      (s) =>
        s.id !== student.id &&
        normalizeStudentNameText(s.studentName).toLowerCase() === lowerNext
    );
    if (isDuplicate) {
      setError(`Nama "${checked.studentName}" sudah ada di Data Siswa.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateTeacherMasterStudent(activeUserUid, student.id, {
        studentName: checked.studentName,
        classLabel: '',
      });
      onStudentsChange(
        sortMasterStudents(
          students.map((s) =>
            s.id === student.id
              ? {
                  ...s,
                  studentName: checked.studentName,
                  classLabel: '',
                }
              : s
          )
        )
      );
      setEditingId(null);
      setNotice(`Data siswa "${checked.studentName}" diperbarui.`);
    } catch {
      setError('Gagal memperbarui data siswa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOne = async (student: TeacherMasterStudent) => {
    if (!activeUserUid || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await deleteTeacherMasterStudent(activeUserUid, student.id);
      onStudentsChange(students.filter((s) => s.id !== student.id));
      if (editingId === student.id) setEditingId(null);
      setNotice(`"${student.studentName}" dihapus dari Data Siswa.`);
    } catch {
      setError('Gagal menghapus nama siswa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFiltered = async () => {
    if (!activeUserUid || saving || filteredStudents.length === 0) return;
    const ids = filteredStudents.map((s) => s.id);
    const idSet = new Set(ids);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await deleteTeacherMasterStudentsBatch(activeUserUid, ids);
      onStudentsChange(students.filter((s) => !idSet.has(s.id)));
      setConfirmClearFiltered(false);
      setNotice(`${ids.length} siswa dari tampilan saat ini telah dihapus.`);
    } catch {
      setError('Gagal menghapus daftar siswa yang dipilih.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Panel Input Siswa"
      className="space-y-3 rounded-2xl border border-[#CFE2F3] bg-[#F8FBFF]/80 p-3.5 shadow-xs sm:p-4"
    >
      {/* Header Panel + Tombol Template */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-[#D8E6F3] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-xs font-bold text-[#0F2942]">
            Data Siswa Pribadi Akun Guru · Template CSV (Ramah Excel)
          </h3>
          <p className="text-[11px] text-[#4B647D] leading-relaxed">
            Hanya tampil di akun guru Anda sendiri (tidak tampil di akun guru lain).
            Struktur template: <strong className="text-[#0F2942]">No</strong>,{' '}
            <strong className="text-[#0F2942]">Nama Lengkap Siswa</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#BFD7ED] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] cursor-pointer transition-colors"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Template</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            onChange={(e) => void handleTemplateFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer transition-colors"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Template</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel Input Siswa"
            className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[#D8E6F3] bg-white text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F2942] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Hasil Evaluasi Import Template */}
      {importEvaluation && (
        <div className="space-y-3 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-[#0F2942]">
                Hasil Evaluasi File: <span className="text-[#0F766E]">{importFileName}</span>
              </p>
              <p className="text-[11px] text-[#334155]">
                Pemisah: <strong>{importEvaluation.detectedDelimiterLabel}</strong>
                {importEvaluation.headerSkipped
                  ? ' · Baris judul kolom otomatis dilewati'
                  : ' · Tidak terdeteksi baris judul kolom'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setImportEvaluation(null);
                setImportFileName(null);
              }}
              className="inline-flex items-center gap-1 self-start rounded-lg border border-[#99F6E4] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              <span>Batal Pratinjau</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-[#BBF7D0] bg-white px-3 py-1.5 text-center">
              <p className="text-sm font-bold text-[#15803D] tabular-nums">
                {importEvaluation.validRows.length}
              </p>
              <p className="text-[10px] font-semibold text-[#166534]">Siap Disimpan</p>
            </div>
            <div className="rounded-lg border border-[#FDE68A] bg-white px-3 py-1.5 text-center">
              <p className="text-sm font-bold text-[#B45309] tabular-nums">
                {importEvaluation.duplicateCount}
              </p>
              <p className="text-[10px] font-semibold text-[#92400E]">Duplikat Dilewati</p>
            </div>
            <div className="rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-center">
              <p className="text-sm font-bold text-[#B91C1C] tabular-nums">
                {importEvaluation.invalidCount}
              </p>
              <p className="text-[10px] font-semibold text-[#991B1B]">Perlu Diperbaiki</p>
            </div>
          </div>

          {importEvaluation.errorRows.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-[#FDE68A] bg-white p-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#92400E]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Daftar Baris Bermasalah / Duplikat ({importEvaluation.errorRows.length})
                </span>
              </div>
              <div className="max-h-36 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#475569]">
                      <th className="py-1 pr-2 font-semibold w-14">Baris</th>
                      <th className="py-1 pr-2 font-semibold">Isi Baris</th>
                      <th className="py-1 font-semibold">Catatan Evaluasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {importEvaluation.errorRows.map((issue) => (
                      <tr key={`${issue.rowNumber}-${issue.rawLine}`}>
                        <td className="py-1 pr-2 font-mono text-[#64748B] tabular-nums">
                          #{issue.rowNumber}
                        </td>
                        <td className="py-1 pr-2 text-[#0F2942] break-words">
                          {issue.studentName || issue.rawLine}
                        </td>
                        <td
                          className={`py-1 font-medium ${
                            issue.severity === 'error'
                              ? 'text-[#B91C1C]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          {issue.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importEvaluation.validRows.length > 0 ? (
            <div className="space-y-2">
              <div className="max-h-32 overflow-y-auto rounded-lg border border-[#CCFBF1] bg-white p-2">
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3 text-[11px]">
                  {importEvaluation.validRows.slice(0, 60).map((row) => (
                    <li
                      key={`${row.rowNumber}-${row.studentName}`}
                      className="truncate rounded-md border border-[#E2E8F0] px-2 py-1 font-medium text-[#0F2942]"
                    >
                      {row.studentName}
                    </li>
                  ))}
                </ul>
                {importEvaluation.validRows.length > 60 && (
                  <p className="mt-1 text-[10px] text-[#64748B]">
                    ...dan {importEvaluation.validRows.length - 60} siswa lainnya.
                  </p>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmImport()}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D8E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163F75] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Simpan {importEvaluation.validRows.length} Siswa Valid</span>
                </button>
              </div>
            </div>
          ) : (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#B91C1C]">
              Belum ada baris baru yang valid untuk disimpan. Perbaiki file CSV lalu unggah kembali.
            </p>
          )}
        </div>
      )}

      {/* Form Input Langsung */}
      <form
        onSubmit={(e) => void handleManualAdd(e)}
        className="space-y-2 rounded-xl border border-[#D8E6F3] bg-white p-3"
      >
        <label
          htmlFor="master-student-manual-input"
          className="block text-xs font-bold text-[#0F2942]"
        >
          Tambah Nama Siswa Secara Langsung
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <textarea
            id="master-student-manual-input"
            rows={2}
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Ketik satu atau banyak nama (dipisahkan baris baru atau koma). Contoh: Ahmad Fauzi, Bunga Citra Lestari"
            className="flex-1 rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !manualInput.trim()}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1B4D8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163F75] disabled:opacity-50 cursor-pointer transition-colors"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Simpan Nama Siswa</span>
          </button>
        </div>
      </form>

      {/* Pesan Status */}
      {notice && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs text-[#166534]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#166534] hover:opacity-75 cursor-pointer"
            aria-label="Tutup pemberitahuan"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-[#B91C1C] hover:opacity-75 cursor-pointer"
            aria-label="Tutup pesan kesalahan"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Daftar Data Siswa Tersimpan */}
      <div className="space-y-2 rounded-xl border border-[#D8E6F3] bg-white p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h4 className="text-xs font-bold text-[#0F2942]">
            Data Siswa Tersimpan ({filteredStudents.length}
            {filteredStudents.length !== students.length
              ? ` dari ${students.length}`
              : ''}
            )
          </h4>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-48 sm:flex-none">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama siswa..."
                className="h-8 w-full rounded-lg border border-[#CFE2F3] bg-white pl-8 pr-2.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void onRefresh()}
              title="Muat ulang Data Siswa"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#CFE2F3] bg-white text-[#1B4D8E] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            {filteredStudents.length > 0 && !confirmClearFiltered && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmClearFiltered(true)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Hapus Terfilter</span>
              </button>
            )}
          </div>
        </div>

        {confirmClearFiltered && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
            <span>
              Hapus <strong>{filteredStudents.length}</strong> siswa yang tampil saat ini
              dari Data Siswa? (Tidak menghapus siswa yang sudah masuk ke kelas.)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmClearFiltered(false)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDeleteFiltered()}
                className="rounded-lg bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        )}

        {isLoading && students.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#BFD7ED] p-4 text-xs text-[#4B647D]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Memuat daftar Data Siswa...</span>
          </div>
        ) : filteredStudents.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFF] p-4 text-center text-xs text-[#4B647D]">
            {students.length === 0
              ? 'Belum ada Data Siswa tersimpan. Tambahkan secara langsung atau unggah template CSV di atas.'
              : 'Tidak ada siswa yang cocok dengan pencarian saat ini.'}
          </p>
        ) : (
          <ul className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredStudents.map((stu, idx) => {
              const isEditing = editingId === stu.id;
              return (
                <li
                  key={stu.id}
                  className="rounded-xl border border-[#D8E6F3] bg-[#F8FBFF]/60 px-2.5 py-1.5 text-xs"
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={80}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-8 flex-1 min-w-0 rounded-lg border border-[#1B4D8E] bg-white px-2 text-xs text-[#0F2942] focus:outline-none"
                        placeholder="Nama lengkap siswa"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveEdit(stu)}
                        aria-label="Simpan perubahan"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D9488] text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Batal ubah"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#64748B] hover:text-[#0F2942] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate font-medium text-[#0F2942]">
                        <span className="mr-1.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                          {idx + 1}.
                        </span>
                        {stu.studentName}
                      </p>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleStartEdit(stu)}
                          aria-label={`Ubah ${stu.studentName}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#4B647D] hover:bg-[#EFF6FF] hover:text-[#1B4D8E] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteOne(stu)}
                          aria-label={`Hapus ${stu.studentName}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
