import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';

// Create a test report with sample data
const testData = [
  {
    'Виконавець': 'Артист Один',
    'Звітний період': '08-2025',
    'Трек': 'Пісня 1',
    'Платформа': 'Spotify',
    'Прослуховування': 1000,
  },
  {
    'Виконавець': 'Артист Один',
    'Звітний період': '08-2025',
    'Трек': 'Пісня 2',
    'Платформа': 'Apple Music',
    'Прослуховування': 500,
  },
  {
    'Виконавець': 'Артист Два',
    'Звітний період': '08-2025',
    'Трек': 'Моя пісня',
    'Платформа': 'Spotify',
    'Прослуховування': 2000,
  },
  {
    'Виконавець': 'Артист Два',
    'Звітний період': '08-2025',
    'Трек': 'Ще одна пісня',
    'Платформа': 'YouTube Music',
    'Прослуховування': 1500,
  },
  {
    'Виконавець': 'Артист Три',
    'Звітний період': '08-2025',
    'Трек': 'Хіт року',
    'Платформа': 'Spotify',
    'Прослуховування': 5000,
  },
];

// Create workbook and worksheet
const worksheet = XLSX.utils.json_to_sheet(testData);
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, worksheet, 'Звіт');

// Save to file
const outputPath = path.join(process.cwd(), 'attached_assets', 'test-report-with-artists.xlsx');
XLSX.writeFile(workbook, outputPath);

console.log(`Test report created at: ${outputPath}`);
console.log(`Total rows: ${testData.length}`);
console.log(`Artists: ${new Set(testData.map(d => d['Виконавець'])).size}`);
