import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Save,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  DEFAULT_INITIATOR_PROFILE_INFO,
  loadInitiatorInfo,
  saveInitiatorInfo,
} from '../services/accessService';
import type { InitiatorProfileInfo } from '../types/kelasSaku';
import { APP_LOGO_SRC } from './PWAInstallButton';

interface InitiatorInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  isInisiator: boolean;
}

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gagal membaca file foto.'));
      image.src = objectUrl;
    });

    const targetSize = 320;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    const minDim = Math.min(img.width, img.height);
    const sx = Math.max(0, (img.width - minDim) / 2);
    const sy = Math.max(0, (img.height - minDim) / 2);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, targetSize, targetSize);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 110000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 118000) {
      throw new Error(
        'Ukuran foto terlalu besar setelah dikompresi. Pilih foto lain yang lebih ringan.'
      );
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function InitiatorInfoModal({
  isOpen,
  onClose,
  user,
  isInisiator,
}: InitiatorInfoModalProps) {
  const [info, setInfo] = useState<InitiatorProfileInfo>(
    DEFAULT_INITIATOR_PROFILE_INFO
  );
  const [draft, setDraft] = useState<InitiatorProfileInfo>(
    DEFAULT_INITIATOR_PROFILE_INFO
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [photoBroken, setPhotoBroken] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsEditing(false);
    setPhotoBroken(false);

    loadInitiatorInfo()
      .then((loaded) => {
        if (!active) return;
        const resolved = loaded || DEFAULT_INITIATOR_PROFILE_INFO;
        setInfo(resolved);
        setDraft(resolved);
      })
      .catch(() => {
        if (!active) return;
        setInfo(DEFAULT_INITIATOR_PROFILE_INFO);
        setDraft(DEFAULT_INITIATOR_PROFILE_INFO);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const canEdit = Boolean(user && isInisiator);

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }

    setErrorMsg(null);
    try {
      const compressed = await resizeImageFileToDataUrl(file);
      setDraft((prev) => ({ ...prev, photoDataUrl: compressed }));
      setPhotoBroken(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses foto inisiator.'
      );
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !user) return;

    if (draft.appName.trim().length < 2 || draft.appDescription.trim().length < 5) {
      setErrorMsg('Isi nama aplikasi dan deskripsi aplikasi terlebih dahulu.');
      return;
    }
    if (draft.initiatorName.trim().length < 2 || draft.initiatorRole.trim().length < 2) {
      setErrorMsg('Isi nama lengkap dan peran inisiator terlebih dahulu.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const saved = await saveInitiatorInfo(draft, user);
      setInfo(saved);
      setDraft(saved);
      setIsEditing(false);
      setNoticeMsg('Informasi aplikasi dan biodata inisiator berhasil disimpan.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan informasi inisiator. Pastikan Anda login dengan akun Inisiator.'
      );
    } finally {
      setSaving(false);
    }
  };

  const activePhoto = isEditing ? draft.photoDataUrl : info.photoDataUrl;
  const appVersion =
    typeof __APP_VERSION__ === 'string' && __APP_VERSION__
      ? __APP_VERSION__
      : '1.0.0';
  const appUpdatedAt =
    typeof __APP_UPDATED_AT__ === 'string' && __APP_UPDATED_AT__
      ? __APP_UPDATED_AT__
      : '-';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="initiator-info-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#D8E6F3] bg-gradient-to-r from-[#EFF6FF] via-[#F8FBFE] to-[#F0FDFA] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#BAE6FD] bg-white text-[#1B4D8E]">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="initiator-info-modal-title"
                className="font-display text-base sm:text-lg font-bold text-[#0F2942] truncate"
              >
                Informasi Aplikasi &amp; Biodata Inisiator
              </h2>
              <p className="text-xs text-[#4B647D] truncate">
                Profil resmi aplikasi Co-Pilot Kelas Saku SD
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && !isEditing && !loading && (
              <button
                type="button"
                onClick={() => {
                  setDraft(info);
                  setIsEditing(true);
                  setErrorMsg(null);
                  setNoticeMsg(null);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ubah Biodata &amp; Foto</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup informasi aplikasi"
              className="rounded-xl p-2 text-[#4B647D] hover:bg-[#E0F2FE]/60 hover:text-[#0F2942] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#4B647D]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1B4D8E]" aria-hidden="true" />
              <span>Memuat informasi aplikasi &amp; biodata inisiator...</span>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]"
                >
                  {errorMsg}
                </div>
              )}

              {noticeMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] px-4 py-3 text-xs font-medium text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" aria-hidden="true" />
                  <span>{noticeMsg}</span>
                </div>
              )}

              {isEditing && canEdit ? (
                <form onSubmit={handleSave} className="space-y-5">
                  {/* Bagian Foto Inisiator */}
                  <div className="flex flex-col gap-4 rounded-2xl border border-[#CFE2F3] bg-[#F8FBFE] p-4 sm:flex-row sm:items-center">
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#BAE6FD] bg-white flex items-center justify-center">
                      {activePhoto && !photoBroken ? (
                        <img
                          src={activePhoto}
                          alt="Foto Inisiator"
                          referrerPolicy="no-referrer"
                          onError={() => setPhotoBroken(true)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <UserIcon className="h-10 w-10 text-[#94A3B8]" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 space-y-2">
                      <p className="text-xs font-bold text-[#0F2942]">
                        Foto Profil Inisiator
                      </p>
                      <p className="text-[11px] text-[#4B647D]">
                        Unggah foto dari perangkat Anda (otomatis disesuaikan ke persegi 320px).
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoSelect}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#1B4D8E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163E73] cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{activePhoto ? 'Ganti Foto' : 'Tambah Foto'}</span>
                        </button>
                        {activePhoto && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((prev) => ({ ...prev, photoDataUrl: '' }));
                              setPhotoBroken(false);
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hapus Foto</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Form Informasi Aplikasi */}
                  <div className="space-y-3 rounded-2xl border border-[#DCEAF6] bg-white p-4">
                    <h3 className="font-display text-sm font-bold text-[#1B4D8E]">
                      Informasi Aplikasi
                    </h3>
                    <div>
                      <label
                        htmlFor="init-app-name"
                        className="block text-xs font-medium text-[#4B647D]"
                      >
                        Nama Aplikasi
                      </label>
                      <input
                        id="init-app-name"
                        type="text"
                        required
                        value={draft.appName}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, appName: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="init-app-desc"
                        className="block text-xs font-medium text-[#4B647D]"
                      >
                        Deskripsi &amp; Tujuan Aplikasi
                      </label>
                      <textarea
                        id="init-app-desc"
                        rows={3}
                        required
                        value={draft.appDescription}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            appDescription: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="init-app-note"
                        className="block text-xs font-medium text-[#4B647D]"
                      >
                        Catatan Penggunaan (Opsional)
                      </label>
                      <textarea
                        id="init-app-note"
                        rows={2}
                        value={draft.appUsageNote}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            appUsageNote: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Form Biodata Inisiator */}
                  <div className="space-y-3 rounded-2xl border border-[#DCEAF6] bg-white p-4">
                    <h3 className="font-display text-sm font-bold text-[#0D9488]">
                      Biodata Inisiator
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="init-person-name"
                          className="block text-xs font-medium text-[#4B647D]"
                        >
                          Nama Lengkap Inisiator
                        </label>
                        <input
                          id="init-person-name"
                          type="text"
                          required
                          value={draft.initiatorName}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              initiatorName: e.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="init-person-role"
                          className="block text-xs font-medium text-[#4B647D]"
                        >
                          Jabatan / Peran
                        </label>
                        <input
                          id="init-person-role"
                          type="text"
                          required
                          value={draft.initiatorRole}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              initiatorRole: e.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="init-person-inst"
                          className="block text-xs font-medium text-[#4B647D]"
                        >
                          Instansi / Sekolah
                        </label>
                        <input
                          id="init-person-inst"
                          type="text"
                          value={draft.institution}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              institution: e.target.value,
                            }))
                          }
                          placeholder="Contoh: SDN 01 Nusantara"
                          className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="init-person-city"
                          className="block text-xs font-medium text-[#4B647D]"
                        >
                          Kota / Wilayah
                        </label>
                        <input
                          id="init-person-city"
                          type="text"
                          value={draft.city}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, city: e.target.value }))
                          }
                          placeholder="Contoh: Bandung, Jawa Barat"
                          className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="init-person-bio"
                        className="block text-xs font-medium text-[#4B647D]"
                      >
                        Biodata / Pesan Singkat Inisiator
                      </label>
                      <textarea
                        id="init-person-bio"
                        rows={3}
                        value={draft.bio}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, bio: e.target.value }))
                        }
                        placeholder="Tuliskan latar belakang singkat, pesan untuk guru, atau visi pengembangan..."
                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="init-person-contact"
                        className="block text-xs font-medium text-[#4B647D]"
                      >
                        Kontak / Email Resmi (Opsional)
                      </label>
                      <input
                        id="init-person-contact"
                        type="text"
                        value={draft.contactInfo}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            contactInfo: e.target.value,
                          }))
                        }
                        placeholder="Contoh: inisiator@sekolah.sch.id"
                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setDraft(info);
                        setIsEditing(false);
                        setErrorMsg(null);
                      }}
                      className="rounded-xl border border-[#CFE2F3] bg-white px-4 py-2 text-xs font-medium text-[#4B647D] hover:text-[#0F2942] cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Simpan Perubahan</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-5">
                  {/* Kartu Informasi Aplikasi */}
                  <section className="rounded-2xl border border-[#DCEAF6] bg-[#F8FBFE] p-4 sm:p-5 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={APP_LOGO_SRC}
                        alt="Logo Aplikasi"
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 shrink-0 rounded-xl border border-[#CFE2F3] bg-white object-contain p-1"
                      />
                      <div className="min-w-0">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#0F2942]">
                          {info.appName}
                        </h3>
                        <p className="text-[11px] text-[#4B647D] tabular-nums">
                          Versi Aplikasi {appVersion} · Diperbarui {appUpdatedAt}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm leading-relaxed text-[#1E3A5F] whitespace-pre-line">
                      {info.appDescription}
                    </p>

                    {info.appUsageNote && (
                      <p className="flex items-start gap-2 text-xs text-[#4B647D] pt-1">
                        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#1B4D8E]" aria-hidden="true" />
                        <span>{info.appUsageNote}</span>
                      </p>
                    )}
                  </section>

                  {/* Kartu Biodata Inisiator */}
                  <section className="rounded-2xl border border-[#BCE3E0] bg-white p-4 sm:p-5 space-y-3.5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#CFE2F3] bg-[#F0F7FC] flex items-center justify-center">
                        {activePhoto && !photoBroken ? (
                          <img
                            src={activePhoto}
                            alt={`Foto ${info.initiatorName}`}
                            referrerPolicy="no-referrer"
                            onError={() => setPhotoBroken(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <UserIcon className="h-10 w-10 text-[#1B4D8E]/70" aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div>
                          <p className="text-[11px] font-semibold text-[#0D9488]">
                            Biodata Inisiator
                          </p>
                          <h3 className="font-display text-base sm:text-lg font-bold text-[#0F2942]">
                            {info.initiatorName}
                          </h3>
                          <p className="text-xs font-semibold text-[#1B4D8E]">
                            {info.initiatorRole}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B647D]">
                          {info.institution && (
                            <span className="inline-flex items-center gap-1.5">
                              <Building2 className="h-3.5 w-3.5 text-[#1B4D8E]" aria-hidden="true" />
                              <span>{info.institution}</span>
                            </span>
                          )}
                          {info.city && (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
                              <span>{info.city}</span>
                            </span>
                          )}
                          {info.contactInfo && (
                            <span className="inline-flex items-center gap-1.5">
                              <Mail className="h-3.5 w-3.5 text-[#1B4D8E]" aria-hidden="true" />
                              <span>{info.contactInfo}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {info.bio && (
                      <p className="border-t border-[#E5EFF8] pt-3 text-xs sm:text-sm leading-relaxed text-[#1E3A5F] whitespace-pre-line">
                        {info.bio}
                      </p>
                    )}

                    {!canEdit && (
                      <p className="border-t border-[#E5EFF8] pt-2.5 text-[11px] text-[#64748B]">
                        Informasi aplikasi dan biodata inisiator hanya dapat diubah oleh akun Inisiator.
                      </p>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
