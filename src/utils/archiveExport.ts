import type {
  ExamAssignmentRecord,
  ExamSubmissionRecord,
  Rombel,
  SavedQuiz,
  TeacherSavedMaterial,
} from '../types/kelasSaku';

export interface ArchiveMaterialRow {
  title: string;
  subject: string;
  gradeLevel: string;
  content: string;
  sourceLabel: string;
  updatedAtLabel: string;
}

export interface StudentQuestionArchiveItem {
  studentName: string;
  rombelName: string;
  materialLabel: string;
  question: string;
  recordedAt: string;
}

export interface ArchiveExportPayload {
  schoolScopeLabel: string;
  teacherName: string;
  generatedAtLabel: string;
  materials: ArchiveMaterialRow[];
  rombels: Rombel[];
  quizzes: SavedQuiz[];
  assignments: ExamAssignmentRecord[];
  submissions: ExamSubmissionRecord[];
  studentQuestions?: StudentQuestionArchiveItem[];
}

export type ArchiveExportFormat = 'doc' | 'pdf' | 'html' | 'csv';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^\s+/, '');
  const neutralized = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatArchiveTimestamp(val: unknown): string {
  if (!val) return '-';
  let date: Date | null = null;
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    date = new Date(val);
  } else if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    date = (val as { toDate: () => Date }).toDate();
  } else if (typeof val === 'object' && 'seconds' in val) {
    const sec = Number((val as { seconds?: unknown }).seconds || 0);
    if (sec > 0) date = new Date(sec * 1000);
  } else if (typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date || Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function normalizeMaterialKey(
  title: string,
  subject: string,
  gradeLevel: string,
  content: string
): string {
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return [clean(title), clean(subject), clean(gradeLevel), clean(content)].join('|');
}

export function collectArchiveMaterials(params: {
  rombels: Rombel[];
  savedMaterials: TeacherSavedMaterial[];
  includeAllSavedMaterials: boolean;
}): ArchiveMaterialRow[] {
  const { rombels, savedMaterials, includeAllSavedMaterials } = params;
  const map = new Map<string, ArchiveMaterialRow & { sources: Set<string> }>();

  for (const rombel of rombels) {
    const entries =
      rombel.materials && rombel.materials.length > 0
        ? rombel.materials
        : rombel.materialTitle.trim() && rombel.materialContent.trim()
        ? [
            {
              id: `legacy-${rombel.id}`,
              rombelId: rombel.id,
              ownerUid: rombel.ownerUid,
              authorName: rombel.teacherName,
              title: rombel.materialTitle,
              subject: rombel.subject,
              gradeLevel: rombel.gradeLevel,
              content: rombel.materialContent,
              createdAtMs: rombel.materialUpdatedAtMs,
            },
          ]
        : [];

    for (const mat of entries) {
      const key = normalizeMaterialKey(
        mat.title,
        mat.subject,
        mat.gradeLevel,
        mat.content
      );
      const sourceText = `Kelas ${rombel.name}`;
      const existing = map.get(key);
      if (existing) {
        existing.sources.add(sourceText);
      } else {
        map.set(key, {
          title: mat.title.trim() || 'Materi SD',
          subject: mat.subject.trim() || rombel.subject,
          gradeLevel: mat.gradeLevel.trim() || rombel.gradeLevel,
          content: mat.content.trim(),
          sourceLabel: sourceText,
          updatedAtLabel: formatArchiveTimestamp(mat.createdAtMs || rombel.materialUpdatedAtMs),
          sources: new Set([sourceText]),
        });
      }
    }
  }

  if (includeAllSavedMaterials) {
    for (const saved of savedMaterials) {
      if (!saved.title.trim() && !saved.content.trim()) continue;
      const key = normalizeMaterialKey(
        saved.title,
        saved.subject,
        saved.gradeLevel,
        saved.content
      );
      const existing = map.get(key);
      if (existing) {
        if (saved.isActive) existing.sources.add('Aktif di Sumber Materi');
      } else {
        const label = saved.isActive ? 'Aktif di Sumber Materi' : 'Tersimpan di Arsip';
        map.set(key, {
          title: saved.title.trim() || 'Materi SD',
          subject: saved.subject.trim() || '-',
          gradeLevel: saved.gradeLevel.trim() || '-',
          content: saved.content.trim(),
          sourceLabel: label,
          updatedAtLabel: formatArchiveTimestamp(saved.updatedAt || saved.createdAt),
          sources: new Set([label]),
        });
      }
    }
  }

  return Array.from(map.values()).map(({ sources, ...row }) => ({
    ...row,
    sourceLabel: Array.from(sources).join(', '),
  }));
}

export function buildArchiveDocumentHtml(
  payload: ArchiveExportPayload,
  forWordDoc: boolean
): string {
  const totalStudents = payload.rombels.reduce(
    (sum, r) => sum + (r.students?.length || 0),
    0
  );
  const scoreValues = payload.submissions.map((s) => s.percentage);
  const avgScore =
    scoreValues.length > 0
      ? Math.round(scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length)
      : 0;
  const maxScore = scoreValues.length > 0 ? Math.max(...scoreValues) : 0;
  const minScore = scoreValues.length > 0 ? Math.min(...scoreValues) : 0;

  const assignmentsByQuizId = new Map<string, ExamAssignmentRecord[]>();
  for (const a of payload.assignments) {
    const list = assignmentsByQuizId.get(a.quizId) || [];
    list.push(a);
    assignmentsByQuizId.set(a.quizId, list);
  }

  const materialSectionHtml =
    payload.materials.length === 0
      ? '<p class="empty-note">Belum ada materi yang diterbitkan pada cakupan ini.</p>'
      : payload.materials
          .map(
            (mat, idx) => `
      <div class="card">
        <div class="card-head">
          <div class="card-title">${idx + 1}. ${escapeHtml(mat.title)}</div>
          <div class="card-meta">
            ${escapeHtml(mat.subject)} · ${escapeHtml(mat.gradeLevel)} · Sumber: ${escapeHtml(mat.sourceLabel)} · ${escapeHtml(mat.updatedAtLabel)}
          </div>
        </div>
        <div class="material-body">${escapeHtml(mat.content).replace(/\n/g, '<br/>')}</div>
      </div>`
          )
          .join('\n');

  const classSectionHtml =
    payload.rombels.length === 0
      ? '<p class="empty-note">Belum ada kelas yang diterbitkan pada cakupan ini.</p>'
      : payload.rombels
          .map((rombel, idx) => {
            const studentRows =
              rombel.students.length === 0
                ? '<tr><td colspan="2" class="muted center">Belum ada daftar siswa.</td></tr>'
                : rombel.students
                    .map(
                      (stu, sIdx) => `
              <tr>
                <td class="num center">${sIdx + 1}</td>
                <td>${escapeHtml(stu.studentName)}</td>
              </tr>`
                    )
                    .join('');
            const matTitles =
              rombel.materials && rombel.materials.length > 0
                ? rombel.materials.map((m) => escapeHtml(m.title)).join(', ')
                : escapeHtml(rombel.materialTitle || '-');
            return `
      <div class="card">
        <div class="card-head">
          <div class="card-title">${idx + 1}. ${escapeHtml(rombel.name)}${rombel.schoolName ? ` — ${escapeHtml(rombel.schoolName)}` : ''}</div>
          <div class="card-meta">
            ${escapeHtml(rombel.subject)} · ${escapeHtml(rombel.gradeLevel)} · Guru: ${escapeHtml(rombel.teacherName || '-')} · Status: Terbit · ${rombel.students.length} siswa
          </div>
        </div>
        <p class="small-note"><strong>Materi terbit di kelas:</strong> ${matTitles}</p>
        <table>
          <thead>
            <tr>
              <th style="width: 48px;" class="center">No</th>
              <th>Nama Lengkap Siswa Resmi</th>
            </tr>
          </thead>
          <tbody>${studentRows}</tbody>
        </table>
      </div>`;
          })
          .join('\n');

  const quizSectionHtml =
    payload.assignments.length === 0 && payload.quizzes.length === 0
      ? '<p class="empty-note">Belum ada kuis yang diterbitkan pada cakupan ini.</p>'
      : `
      <table>
        <thead>
          <tr>
            <th style="width: 42px;" class="center">No</th>
            <th>Judul Kuis</th>
            <th>Kelas</th>
            <th>Mapel &amp; Tingkat</th>
            <th class="center">Soal</th>
            <th class="center">Skor Maks</th>
            <th class="center">Status</th>
            <th class="center">Mode</th>
          </tr>
        </thead>
        <tbody>
          ${payload.assignments
            .map(
              (a, idx) => `
          <tr>
            <td class="center num">${idx + 1}</td>
            <td><strong>${escapeHtml(a.quizTitle)}</strong></td>
            <td>${escapeHtml(a.rombelName)}</td>
            <td>${escapeHtml(a.subject)} · ${escapeHtml(a.gradeLevel)}</td>
            <td class="center num">${a.questionCount}</td>
            <td class="center num">${a.totalMaxScore}</td>
            <td class="center">${a.active ? 'Aktif' : 'Nonaktif'}</td>
            <td class="center">${a.singleAttempt ? '1x' : 'Multi'}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
      ${payload.quizzes
        .map((quiz, qIdx) => {
          const targetClasses = (assignmentsByQuizId.get(quiz.id) || [])
            .map((a) => a.rombelName)
            .join(', ');
          const questionsHtml = quiz.questions
            .map((q) => {
              const optsHtml =
                q.type === 'Pilihan Ganda' && q.options && q.options.length > 0
                  ? `<div class="options">${q.options
                      .map((opt) => `<div>${escapeHtml(opt)}</div>`)
                      .join('')}</div>`
                  : '';
              return `
            <div class="question-item">
              <div><strong>${q.number}. [${escapeHtml(q.difficulty)} · ${escapeHtml(q.type)} · Bobot ${q.scoreWeight}]</strong> ${escapeHtml(q.question)}</div>
              ${optsHtml}
              <div class="answer-key">Kunci: <strong>${escapeHtml(q.answerKey)}</strong>${q.explanation ? ` · Pembahasan: ${escapeHtml(q.explanation)}` : ''}</div>
            </div>`;
            })
            .join('');
          return `
      <div class="card">
        <div class="card-head">
          <div class="card-title">Paket Kuis ${qIdx + 1}: ${escapeHtml(quiz.title)}</div>
          <div class="card-meta">
            ${escapeHtml(quiz.subject)} · ${escapeHtml(quiz.gradeLevel)} · ${quiz.questions.length} soal · Skor Maks ${quiz.totalMaxScore}${targetClasses ? ` · Diterbitkan di: ${escapeHtml(targetClasses)}` : ''}
          </div>
        </div>
        ${questionsHtml}
      </div>`;
        })
        .join('\n')}`;

  const gradeRowsHtml =
    payload.submissions.length === 0
      ? '<tr><td colspan="8" class="muted center">Belum ada siswa yang mengumpulkan jawaban kuis pada cakupan ini.</td></tr>'
      : payload.submissions
          .map((sub, idx) => {
            const exitLabel =
              typeof sub.exitAttemptCount === 'number'
                ? sub.exitAttemptCount > 0
                  ? `<div style="font-size:10px;color:#b45309;font-weight:700;margin-top:2px;">Mencoba keluar aplikasi: ${sub.exitAttemptCount}x</div>`
                  : `<div style="font-size:10px;color:#0f766e;margin-top:2px;">Tetap fokus (0x keluar)</div>`
                : '';
            return `
        <tr>
          <td class="center num">${idx + 1}</td>
          <td><strong>${escapeHtml(sub.studentName)}</strong>${exitLabel}</td>
          <td>${escapeHtml(sub.rombelName)}</td>
          <td>${escapeHtml(sub.quizTitle)}</td>
          <td class="center num">${sub.correctCount}/${sub.totalQuestions}</td>
          <td class="center num">${sub.totalScore}/${sub.maxScore}</td>
          <td class="center num ${sub.percentage >= 75 ? 'score-good' : 'score-warn'}"><strong>${sub.percentage}</strong></td>
          <td class="center">${escapeHtml(formatArchiveTimestamp(sub.submittedAt))}</td>
        </tr>`;
          })
          .join('');

  const gradeSummaryHtml =
    payload.submissions.length > 0
      ? `
      <table class="summary-strip" style="margin-bottom: 10px;">
        <tr>
          <td><strong>Total Pengerjaan:</strong> ${payload.submissions.length} siswa</td>
          <td><strong>Rata-rata Nilai:</strong> ${avgScore}</td>
          <td><strong>Nilai Tertinggi:</strong> ${maxScore}</td>
          <td><strong>Nilai Terendah:</strong> ${minScore}</td>
        </tr>
      </table>`
      : '';

  const wordNamespace = forWordDoc
    ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"'
    : '';

  const printToolbar = forWordDoc
    ? ''
    : `
  <div class="no-print toolbar">
    <div>
      <strong>Laporan Arsip Co-Pilot Kelas Saku SD</strong> · ${escapeHtml(payload.schoolScopeLabel)}
    </div>
    <button type="button" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>`;

  return `<!DOCTYPE html>
<html lang="id"${wordNamespace}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Arsip Lengkap - ${escapeHtml(payload.schoolScopeLabel)}</title>
  <style>
    body {
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      color: #0f2942;
      background: #ffffff;
      margin: 0;
      padding: ${forWordDoc ? '12px' : '24px'};
      line-height: 1.5;
      font-size: 12px;
    }
    .doc-wrap {
      max-width: 960px;
      margin: 0 auto;
    }
    .header-box {
      border: 2px solid #1b4d8e;
      background: #f0f7fc;
      padding: 16px 20px;
      border-radius: 8px;
      margin-bottom: 18px;
    }
    .header-box h1 {
      margin: 0 0 6px 0;
      font-size: 19px;
      color: #1b4d8e;
    }
    .header-meta {
      font-size: 11px;
      color: #334155;
      margin: 0;
    }
    .kpi-grid {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0 22px 0;
    }
    .kpi-grid td {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      padding: 10px 8px;
      text-align: center;
      width: 20%;
    }
    .kpi-num {
      display: block;
      font-size: 18px;
      font-weight: 700;
      color: #0f2942;
    }
    .kpi-label {
      font-size: 10px;
      color: #475569;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    h2 {
      font-size: 14px;
      color: #ffffff;
      background: #1b4d8e;
      padding: 8px 12px;
      border-radius: 6px;
      margin: 22px 0 10px 0;
    }
    h2.teal { background: #0f766e; }
    h2.indigo { background: #4338ca; }
    h2.slate { background: #334155; }
    .card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 12px;
      margin-bottom: 12px;
      background: #ffffff;
      page-break-inside: avoid;
    }
    .card-head {
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 6px;
      margin-bottom: 8px;
    }
    .card-title {
      font-weight: 700;
      font-size: 13px;
      color: #0f2942;
    }
    .card-meta {
      font-size: 10.5px;
      color: #475569;
      margin-top: 2px;
    }
    .material-body {
      font-size: 11.5px;
      color: #1e293b;
      white-space: normal;
    }
    .small-note {
      font-size: 11px;
      color: #334155;
      margin: 0 0 8px 0;
    }
    .empty-note {
      font-style: italic;
      color: #64748b;
      border: 1px dashed #cbd5e1;
      padding: 10px;
      border-radius: 6px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 11px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #e2e8f0;
      color: #0f2942;
      font-weight: 700;
    }
    .summary-strip td {
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      text-align: center;
      font-size: 11px;
    }
    .center { text-align: center; }
    .num { font-variant-numeric: tabular-nums; }
    .muted { color: #64748b; }
    .question-item {
      border-top: 1px dashed #e2e8f0;
      padding-top: 8px;
      margin-top: 8px;
      font-size: 11.5px;
      page-break-inside: avoid;
    }
    .question-item:first-of-type {
      border-top: none;
      padding-top: 0;
      margin-top: 0;
    }
    .options {
      margin: 4px 0 4px 16px;
      color: #334155;
    }
    .answer-key {
      margin-top: 4px;
      font-size: 10.5px;
      color: #0f766e;
      background: #f0fdfa;
      padding: 3px 6px;
      border-radius: 4px;
    }
    .score-good { background: #ccfbf1; color: #0f766e; }
    .score-warn { background: #fef3c7; color: #92400e; }
    .footer-note {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      font-size: 10.5px;
      color: #475569;
      text-align: center;
    }
    .toolbar {
      position: sticky;
      top: 0;
      background: #0f2942;
      color: #ffffff;
      padding: 10px 16px;
      margin: -24px -24px 20px -24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      font-size: 12px;
    }
    .toolbar button {
      background: #0d9488;
      color: #ffffff;
      border: none;
      padding: 8px 14px;
      border-radius: 6px;
      font-weight: 700;
      cursor: pointer;
      font-size: 12px;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
      .page-break { page-break-before: always; }
    }
  </style>
</head>
<body>
  ${printToolbar}
  <div class="doc-wrap">
    <div class="header-box">
      <h1>Arsip Lengkap Co-Pilot Kelas Saku SD</h1>
      <p class="header-meta">
        <strong>Cakupan:</strong> ${escapeHtml(payload.schoolScopeLabel)} &nbsp;|&nbsp;
        <strong>Guru:</strong> ${escapeHtml(payload.teacherName || 'Guru SD')} &nbsp;|&nbsp;
        <strong>Diunduh:</strong> ${escapeHtml(payload.generatedAtLabel)}
      </p>
    </div>

    <table class="kpi-grid">
      <tr>
        <td><span class="kpi-num">${payload.materials.length}</span><span class="kpi-label">Materi</span></td>
        <td><span class="kpi-num">${payload.rombels.length}</span><span class="kpi-label">Kelas Terbit</span></td>
        <td><span class="kpi-num">${totalStudents}</span><span class="kpi-label">Siswa Resmi</span></td>
        <td><span class="kpi-num">${payload.assignments.length}</span><span class="kpi-label">Kuis Terbit</span></td>
        <td><span class="kpi-num">${payload.submissions.length}</span><span class="kpi-label">Nilai Siswa</span></td>
      </tr>
    </table>

    <h2>1. Materi yang Diterbitkan (${payload.materials.length})</h2>
    ${materialSectionHtml}

    <h2 class="teal page-break">2. Kelas yang Diterbitkan &amp; Daftar Siswa (${payload.rombels.length})</h2>
    ${classSectionHtml}

    <h2 class="indigo page-break">3. Kuis yang Diterbitkan &amp; Kunci Jawaban (${payload.assignments.length})</h2>
    ${quizSectionHtml}

    <h2 class="slate page-break">4. Rekap Hasil Nilai Siswa — Nama &amp; Nilai (${payload.submissions.length})</h2>
    ${gradeSummaryHtml}
    <table>
      <thead>
        <tr>
          <th style="width: 38px;" class="center">No</th>
          <th>Nama Siswa</th>
          <th>Kelas</th>
          <th>Judul Kuis</th>
          <th class="center">Benar/Total</th>
          <th class="center">Skor/Maks</th>
          <th class="center">Nilai (0-100)</th>
          <th class="center">Waktu Kumpul</th>
        </tr>
      </thead>
      <tbody>
        ${gradeRowsHtml}
      </tbody>
    </table>

    <div class="footer-note">
      Co-Pilot Kelas Saku SD · Versi 2.1 · Inisiator: TRISWANTO, S.I.P.
    </div>
  </div>
</body>
</html>`;
}

export function buildArchiveCsv(payload: ArchiveExportPayload): string {
  const lines: string[] = [];
  const pushRow = (cols: unknown[]) => lines.push(cols.map(escapeCsvCell).join(','));

  pushRow(['ARSIP LENGKAP CO-PILOT KELAS SAKU SD']);
  pushRow(['Cakupan', payload.schoolScopeLabel]);
  pushRow(['Guru', payload.teacherName || 'Guru SD']);
  pushRow(['Diunduh', payload.generatedAtLabel]);
  lines.push('');

  pushRow(['=== BAGIAN 1: MATERI DITERBITKAN ===']);
  pushRow(['No', 'Judul Materi', 'Mata Pelajaran', 'Tingkat', 'Sumber / Kelas', 'Waktu', 'Isi Materi']);
  if (payload.materials.length === 0) {
    pushRow(['-', 'Belum ada materi diterbitkan', '', '', '', '', '']);
  } else {
    payload.materials.forEach((mat, idx) => {
      pushRow([
        idx + 1,
        mat.title,
        mat.subject,
        mat.gradeLevel,
        mat.sourceLabel,
        mat.updatedAtLabel,
        mat.content.replace(/\r?\n/g, ' '),
      ]);
    });
  }
  lines.push('');

  pushRow(['=== BAGIAN 2: KELAS DITERBITKAN & DAFTAR SISWA ===']);
  pushRow(['No', 'Nama Kelas', 'Sekolah', 'Mata Pelajaran', 'Tingkat', 'Guru', 'Nama Siswa Resmi']);
  if (payload.rombels.length === 0) {
    pushRow(['-', 'Belum ada kelas diterbitkan', '', '', '', '', '']);
  } else {
    let rowNo = 1;
    for (const rombel of payload.rombels) {
      if (rombel.students.length === 0) {
        pushRow([
          rowNo++,
          rombel.name,
          rombel.schoolName || '',
          rombel.subject,
          rombel.gradeLevel,
          rombel.teacherName || '',
          '(Belum ada siswa)',
        ]);
      } else {
        for (const stu of rombel.students) {
          pushRow([
            rowNo++,
            rombel.name,
            rombel.schoolName || '',
            rombel.subject,
            rombel.gradeLevel,
            rombel.teacherName || '',
            stu.studentName,
          ]);
        }
      }
    }
  }
  lines.push('');

  pushRow(['=== BAGIAN 3: KUIS DITERBITKAN & SOAL ===']);
  pushRow([
    'No',
    'Judul Kuis',
    'Kelas Terbit',
    'Status',
    'No Soal',
    'Tingkat',
    'Tipe',
    'Pertanyaan',
    'Pilihan',
    'Kunci Jawaban',
    'Bobot Skor',
    'Pembahasan',
  ]);
  if (payload.assignments.length === 0) {
    pushRow(['-', 'Belum ada kuis diterbitkan', '', '', '', '', '', '', '', '', '', '']);
  } else {
    const quizMap = new Map(payload.quizzes.map((q) => [q.id, q]));
    let rowNo = 1;
    for (const a of payload.assignments) {
      const quiz = quizMap.get(a.quizId);
      const statusLabel = `${a.active ? 'Aktif' : 'Nonaktif'} / ${a.singleAttempt ? '1x' : 'Multi'}`;
      if (!quiz || quiz.questions.length === 0) {
        pushRow([
          rowNo++,
          a.quizTitle,
          a.rombelName,
          statusLabel,
          '-',
          a.gradeLevel,
          '-',
          `(Paket ${a.questionCount} soal · Skor maks ${a.totalMaxScore})`,
          '',
          '',
          a.totalMaxScore,
          '',
        ]);
      } else {
        for (const q of quiz.questions) {
          pushRow([
            rowNo++,
            a.quizTitle,
            a.rombelName,
            statusLabel,
            q.number,
            q.difficulty,
            q.type,
            q.question,
            (q.options || []).join(' | '),
            q.answerKey,
            q.scoreWeight,
            q.explanation || '',
          ]);
        }
      }
    }
  }
  lines.push('');

  pushRow(['=== BAGIAN 4: HASIL NILAI SISWA (NAMA & NILAI) ===']);
  pushRow([
    'No',
    'Nama Siswa',
    'Kelas',
    'Judul Kuis',
    'Mencoba Keluar (x)',
    'Benar',
    'Total Soal',
    'Skor',
    'Skor Maks',
    'Nilai (0-100)',
    'Waktu Kumpul',
  ]);
  if (payload.submissions.length === 0) {
    pushRow(['-', 'Belum ada nilai siswa', '', '', '', '', '', '', '', '', '']);
  } else {
    payload.submissions.forEach((sub, idx) => {
      pushRow([
        idx + 1,
        sub.studentName,
        sub.rombelName,
        sub.quizTitle,
        typeof sub.exitAttemptCount === 'number' ? sub.exitAttemptCount : '-',
        sub.correctCount,
        sub.totalQuestions,
        sub.totalScore,
        sub.maxScore,
        sub.percentage,
        formatArchiveTimestamp(sub.submittedAt),
      ]);
    });
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildArchiveFilename(
  scopeLabel: string,
  ext: ArchiveExportFormat
): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const slug = scopeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'semua-kelas';
  return `Arsip-Kelas-Saku-${slug}-${datePart}.${ext}`;
}

export function triggerArchiveDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
