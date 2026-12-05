import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { buildSemesterRecapWorkbook, type SemesterExportGroup } from './multiMonthExportUtils';

const groups: SemesterExportGroup[] = [
  {
    kelas: 1,
    rombel: 'A',
    rows: [
      {
        nama: 'Siswa A',
        kelas: 1,
        rombel: 'A',
        program: 'Tahsin',
        score: {
          monthlyScores: [80, 81, null, null, null, 82.4],
          semesterAverage: 82,
          isEndMonthProjected: true,
        },
      },
    ],
  },
  {
    kelas: 1,
    rombel: 'B',
    rows: [],
  },
];

describe('semester recap Excel export', () => {
  it('creates a separate worksheet for each rombel', () => {
    const workbook = buildSemesterRecapWorkbook(groups, [1, 2, 3, 4, 5, 6], 2026);

    expect(workbook.SheetNames).toEqual(['1A', '1B']);
  });

  it('exports monthly scores, rounded average, predicate, and projection note as editable values', () => {
    const workbook = buildSemesterRecapWorkbook(groups, [1, 2, 3, 4, 5, 6], 2026);
    const worksheet = workbook.Sheets['1A'];

    if (!worksheet) throw new Error('Worksheet 1A tidak ditemukan');

    const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, range: 4 }) as unknown[][];

    expect(rows[0]).toEqual([
      'No.', 'Nama Siswa', 'Rombel', 'Program',
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Rata-rata Semester', 'Predikat', 'Keterangan',
    ]);
    expect(rows[1]).toEqual([
      1, 'Siswa A', '1A', 'Tahsin', 80, 81, '', '', '', 82.4,
      82, 'Baik', 'Juni diproyeksikan dari rata-rata bulan sebelumnya',
    ]);
  });
});