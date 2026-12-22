export interface ParsedStudentRow {
  rowNumber: number;
  studentName: string;
  classLabel: string;
}

export interface StudentTemplateRowIssue {
  rowNumber: number;
  rawLine: string;
  studentName: string;
  classLabel: string;
  reason: string;
  severity: 'error' | 'duplicate';
}

export interface StudentTemplateEvaluation {
  detectedDelimiter: ',' | ';' | '\t';
  detectedDelimiterLabel: string;
  headerSkipped: boolean;
  totalDataRows: number;
  validRows: ParsedStudentRow[];
  errorRows: StudentTemplateRowIssue[];
  duplicateCount: number;
  invalidCount: number;
}

const VALID_NAME_REGEX = /^[\p{L}\p{M}0-9\s.'’\-(),/]+$/u;
const HAS_LETTER_REGEX = /[\p{L}]/u;

export function normalizeStudentNameText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function normalizeClassLabelText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function validateSingleStudentEntry(
  rawName: string,
  rawClassLabel = ''
): { ok: true; studentName: string; classLabel: string } | { ok: false; reason: string } {
  const studentName = normalizeStudentNameText(rawName);
  const classLabel = normalizeClassLabelText(rawClassLabel);

  if (!studentName) {
    return { ok: false, reason: 'Nama siswa kosong.' };
  }
  if (studentName.length < 2) {
    return { ok: false, reason: 'Nama terlalu pendek (minimal 2 huruf).' };
  }
  if (studentName.length > 80) {
    return { ok: false, reason: 'Nama terlalu panjang (maksimal 80 karakter).' };
  }
  if (!HAS_LETTER_REGEX.test(studentName)) {
    return { ok: false, reason: 'Nama siswa harus memuat huruf.' };
  }
  if (!VALID_NAME_REGEX.test(studentName)) {
    return {
      ok: false,
      reason: 'Nama mengandung karakter/simbol yang tidak diperbolehkan.',
    };
  }
  if (classLabel.length > 40) {
    return {
      ok: false,
      reason: 'Label kelas terlalu panjang (maksimal 40 karakter).',
    };
  }

  return { ok: true, studentName, classLabel: '' };
}

function escapeCsvCell(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (/[",;\t]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

export function buildStudentTemplateCsv(): string {
  const rows: string[][] = [
    ['No', 'Nama Lengkap Siswa'],
    ['1', 'Ahmad Fauzi'],
    ['2', 'Bunga Citra Lestari'],
    ['3', 'Cahyo Pratama'],
  ];
  // Tambahkan UTF-8 BOM agar Microsoft Excel langsung membaca kolom & karakter dengan rapi
  return `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`;
}

export function downloadStudentTemplateCsv(): void {
  const csvContent = buildStudentTemplateCsv();
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'template-input-siswa-sd.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function splitDelimitedLine(line: string, delimiter: ',' | ';' | '\t'): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }

  result.push(current.trim());
  return result;
}

function detectDelimiter(sampleLines: string[]): ',' | ';' | '\t' {
  const candidates: Array<',' | ';' | '\t'> = [',', ';', '\t'];
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let score = 0;
    for (const line of sampleLines.slice(0, 5)) {
      const cols = splitDelimitedLine(line, delim);
      if (cols.length > 1) {
        score += cols.length;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }

  return best;
}

function isLikelyHeaderRow(cols: string[]): boolean {
  const joined = cols.map((c) => c.toLowerCase()).join(' | ');
  const hasNameKeyword = /\b(nama|siswa|student|peserta)\b/i.test(joined);
  const hasMetaKeyword = /\b(no|nomor|#|kelas|rombel|class|lengkap)\b/i.test(joined);
  if (hasNameKeyword && hasMetaKeyword) return true;
  if (cols.length <= 2 && /^(nama|nama siswa|nama lengkap|nama lengkap siswa)$/i.test((cols[0] || '').trim())) {
    return true;
  }
  return false;
}

export function parseAndValidateStudentTemplate(
  rawText: string,
  existingMasterNames: string[] = []
): StudentTemplateEvaluation {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = cleaned.split('\n');

  const nonEmptyEntries: Array<{ rowNumber: number; text: string }> = [];
  rawLines.forEach((line, idx) => {
    if (line.trim().length > 0) {
      nonEmptyEntries.push({ rowNumber: idx + 1, text: line });
    }
  });

  if (nonEmptyEntries.length === 0) {
    return {
      detectedDelimiter: ',',
      detectedDelimiterLabel: 'Koma (,)',
      headerSkipped: false,
      totalDataRows: 0,
      validRows: [],
      errorRows: [],
      duplicateCount: 0,
      invalidCount: 0,
    };
  }

  const delimiter = detectDelimiter(nonEmptyEntries.map((e) => e.text));
  const delimiterLabel =
    delimiter === ';'
      ? 'Titik koma (;)'
      : delimiter === '\t'
      ? 'Tab (TSV)'
      : 'Koma (,)';

  const firstCols = splitDelimitedLine(nonEmptyEntries[0].text, delimiter);
  const headerSkipped = isLikelyHeaderRow(firstCols);

  let nameColIdx = -1;
  let classColIdx = -1;

  if (headerSkipped) {
    firstCols.forEach((col, idx) => {
      const lower = col.trim().toLowerCase();
      if (
        nameColIdx === -1 &&
        /\b(nama|siswa|student|peserta)\b/.test(lower)
      ) {
        nameColIdx = idx;
      } else if (
        classColIdx === -1 &&
        /\b(kelas|rombel|class|tingkat)\b/.test(lower)
      ) {
        classColIdx = idx;
      }
    });
  }

  const dataEntries = headerSkipped ? nonEmptyEntries.slice(1) : nonEmptyEntries;

  const existingSet = new Set(
    existingMasterNames.map((n) => normalizeStudentNameText(n).toLowerCase())
  );
  const seenInFile = new Map<string, number>();

  const validRows: ParsedStudentRow[] = [];
  const errorRows: StudentTemplateRowIssue[] = [];

  for (const entry of dataEntries) {
    const cols = splitDelimitedLine(entry.text, delimiter);

    // Abaikan baris yang seluruh selnya kosong (mis. ",,")
    if (cols.every((c) => c.trim() === '')) {
      continue;
    }

    let rawName = '';

    if (nameColIdx >= 0) {
      rawName = cols[nameColIdx] ?? '';
    } else if (cols.length >= 2) {
      const firstIsNumber = /^\d+\.?$/.test(cols[0].trim());
      rawName = firstIsNumber ? (cols[1] ?? '') : (cols[0] ?? '');
    } else {
      rawName = cols[0] ?? '';
    }

    const validation = validateSingleStudentEntry(rawName, '');
    if (!validation.ok) {
      errorRows.push({
        rowNumber: entry.rowNumber,
        rawLine: entry.text.trim(),
        studentName: normalizeStudentNameText(rawName),
        classLabel: '',
        reason: validation.reason,
        severity: 'error',
      });
      continue;
    }

    const key = validation.studentName.toLowerCase();
    const prevRowNumber = seenInFile.get(key);
    if (prevRowNumber !== undefined) {
      errorRows.push({
        rowNumber: entry.rowNumber,
        rawLine: entry.text.trim(),
        studentName: validation.studentName,
        classLabel: '',
        reason: `Duplikat dengan baris ${prevRowNumber} di dalam file.`,
        severity: 'duplicate',
      });
      continue;
    }

    if (existingSet.has(key)) {
      errorRows.push({
        rowNumber: entry.rowNumber,
        rawLine: entry.text.trim(),
        studentName: validation.studentName,
        classLabel: '',
        reason: 'Sudah terdaftar di Data Siswa tersimpan.',
        severity: 'duplicate',
      });
      continue;
    }

    seenInFile.set(key, entry.rowNumber);
    validRows.push({
      rowNumber: entry.rowNumber,
      studentName: validation.studentName,
      classLabel: '',
    });
  }

  const duplicateCount = errorRows.filter((e) => e.severity === 'duplicate').length;
  const invalidCount = errorRows.filter((e) => e.severity === 'error').length;

  return {
    detectedDelimiter: delimiter,
    detectedDelimiterLabel: delimiterLabel,
    headerSkipped,
    totalDataRows: validRows.length + errorRows.length,
    validRows,
    errorRows,
    duplicateCount,
    invalidCount,
  };
}
