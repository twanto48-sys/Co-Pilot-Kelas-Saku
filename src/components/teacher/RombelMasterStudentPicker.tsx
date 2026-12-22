import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Rombel, TeacherMasterStudent } from '../../types/kelasSaku';

interface RombelMasterStudentPickerProps {
  rombel: Rombel;
  masterStudents: TeacherMasterStudent[];
  isLoadingMaster: boolean;
  rombelBusy: boolean;
  onAddSelectedNames: (selectedNames: string[]) => Promise<boolean>;
  onOpenMasterInput: () => void;
}

export function RombelMasterStudentPicker({
  rombel,
  masterStudents,
  isLoadingMaster,
  rombelBusy,
  onAddSelectedNames,
  onOpenMasterInput,
}: RombelMasterStudentPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const existingNameSet = useMemo(
    () =>
      new Set(
        rombel.students.map((s) => s.studentName.replace(/\s+/g, ' ').trim().toLowerCase())
      ),
    [rombel.students]
  );

  const availableCount = useMemo(
    () =>
      masterStudents.filter(
        (s) => !existingNameSet.has(s.studentName.replace(/\s+/g, ' ').trim().toLowerCase())
      ).length,
    [masterStudents, existingNameSet]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return masterStudents;
    return masterStudents.filter((s) => s.studentName.toLowerCase().includes(q));
  }, [masterStudents, searchQuery]);

  const selectableFilteredIds = useMemo(
    () =>
      filteredStudents
        .filter(
          (s) =>
            !existingNameSet.has(s.studentName.replace(/\s+/g, ' ').trim().toLowerCase())
        )
        .map((s) => s.id),
    [filteredStudents, existingNameSet]
  );

  const selectedValidStudents = useMemo(() => {
    const idSet = new Set(selectedIds);
    return masterStudents.filter(
      (s) =>
        idSet.has(s.id) &&
        !existingNameSet.has(s.studentName.replace(/\s+/g, ' ').trim().toLowerCase())
    );
  }, [masterStudents, selectedIds, existingNameSet]);

  const allSelectableFilteredChecked =
    selectableFilteredIds.length > 0 &&
    selectableFilteredIds.every((id) => selectedIds.includes(id));

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelectableFilteredChecked) {
      const removeSet = new Set(selectableFilteredIds);
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...selectableFilteredIds])));
    }
  };

  const handleSubmitSelected = async () => {
    if (selectedValidStudents.length === 0 || rombelBusy) return;
    const names = selectedValidStudents.map((s) => s.studentName);
    const ok = await onAddSelectedNames(names);
    if (ok) {
      setSelectedIds([]);
    }
  };

  return (
    <div className="rounded-xl border border-[#BFDBFE] bg-[#F0F7FF]/80 overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full min-h-[42px] items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#E0F0FF] cursor-pointer transition-colors"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Users className="h-4 w-4 shrink-0 text-[#1B4D8E]" aria-hidden="true" />
          <div className="min-w-0 leading-tight">
            <span className="text-xs font-bold text-[#1B4D8E]">
              Ambil dari Data Siswa (Input Siswa)
            </span>
            <p className="text-[11px] text-[#4B647D]">
              {isLoadingMaster
                ? 'Memuat daftar Data Siswa...'
                : masterStudents.length === 0
                ? 'Belum ada Data Siswa tersimpan'
                : `${availableCount} siswa siap dipilih dari ${masterStudents.length} data tersimpan`}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#1B4D8E]">
          <span>{isOpen ? 'Tutup' : 'Pilih Siswa'}</span>
          {isOpen ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </span>
      </button>

      {isOpen && (
        <div className="space-y-2.5 border-t border-[#BFDBFE] bg-white p-3">
          {masterStudents.length === 0 ? (
            <div className="flex flex-col items-start justify-between gap-2 rounded-lg border border-dashed border-[#BFD7ED] bg-[#F8FBFF] p-3 sm:flex-row sm:items-center">
              <p className="text-[11px] text-[#4B647D]">
                Belum ada nama di menu <strong>Input Siswa</strong>. Tambahkan daftar
                siswa sekali di sana agar bisa langsung dipilih ke kelas ini, atau gunakan
                input manual di bawah.
              </p>
              <button
                type="button"
                onClick={onOpenMasterInput}
                className="shrink-0 rounded-lg border border-[#1B4D8E] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] cursor-pointer"
              >
                Buka Input Siswa
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama di Data Siswa..."
                    className="h-9 w-full rounded-lg border border-[#CFE2F3] bg-white pl-8 pr-2.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={selectableFilteredIds.length === 0}
                  onClick={handleToggleSelectAll}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[#CFE2F3] bg-[#F8FBFF] px-3 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
                >
                  {allSelectableFilteredChecked
                    ? 'Batal Pilih Semua'
                    : `Pilih Semua (${selectableFilteredIds.length})`}
                </button>
              </div>

              {filteredStudents.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#BFD7ED] p-3 text-center text-[11px] text-[#4B647D]">
                  Tidak ada siswa yang sesuai pencarian.
                </p>
              ) : (
                <ul className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredStudents.map((stu) => {
                    const alreadyInRombel = existingNameSet.has(
                      stu.studentName.replace(/\s+/g, ' ').trim().toLowerCase()
                    );
                    const checked = !alreadyInRombel && selectedIds.includes(stu.id);
                    return (
                      <li key={stu.id}>
                        <label
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                            alreadyInRombel
                              ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                              : checked
                              ? 'border-[#0D9488] bg-[#F0FDFA] text-[#0F2942] cursor-pointer'
                              : 'border-[#D8E6F3] bg-white text-[#0F2942] hover:bg-[#F8FBFF] cursor-pointer'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={alreadyInRombel || rombelBusy}
                              checked={checked}
                              onChange={() => toggleOne(stu.id)}
                              className="h-3.5 w-3.5 rounded accent-[#0D9488]"
                            />
                            <span className="min-w-0 truncate font-medium">
                              {stu.studentName}
                            </span>
                          </span>
                          {alreadyInRombel && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-[#64748B]">
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Terdaftar</span>
                            </span>
                          )}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5">
                <p className="text-[11px] text-[#4B647D]">
                  Dipilih: <strong className="text-[#0F2942]">{selectedValidStudents.length}</strong> siswa baru
                </p>
                <button
                  type="button"
                  disabled={rombelBusy || selectedValidStudents.length === 0}
                  onClick={() => void handleSubmitSelected()}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D8E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163F75] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {rombelBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    Tambahkan {selectedValidStudents.length > 0 ? `${selectedValidStudents.length} ` : ''}
                    Siswa Terpilih
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
