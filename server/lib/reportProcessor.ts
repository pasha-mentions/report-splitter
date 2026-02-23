import * as XLSX from 'xlsx';
import type { ReportRow, ArtistReportResult, ProcessResult, InsertRoyalty } from '@shared/schema';
import {
  getOrCreateArtistFolder,
  uploadFileToFolder,
  getFolderLink,
  getOrCreateOriginalReportsFolder,
} from './googleDrive';
import { db } from '../db';
import { songs, royalties } from '@shared/schema';
import { eq, and, or } from 'drizzle-orm';

/**
 * Нормалізувати ім'я артиста (видалити зайві пробіли, спеціальні символи для файлової системи)
 */
function normalizeArtistName(name: string): string {
  return name.trim().replace(/[/\\?%*:|"<>]/g, '-');
}

/**
 * Зберегти нові пісні в базу даних
 * Пісня вважається новою якщо:
 * 1. Новий артист (якого не було раніше) + його перша пісня
 * 2. Існуючий артист + нова пісня (яка не зустрічалася раніше)
 */
export async function saveSongsFromRows(rows: any[], reportPeriod: string): Promise<void> {
  try {
    console.log('\n🎵 Analyzing songs for period:', reportPeriod);
    
    // Витягаємо унікальні пісні з рядків
    const songMap = new Map<string, { isrc: string | null; title: string; artist: string; album: string | null }>();
    
    for (const row of rows) {
      const isrc = row['ISRC']?.toString().trim() || null;
      const title = row['Title']?.toString().trim();
      const artist = row['Artist']?.toString().trim();
      const album = row['Album']?.toString().trim() || null;
      
      // Пропускаємо рядки без назви або артиста
      if (!title || !artist) {
        continue;
      }
      
      // Створюємо унікальний ключ: якщо є ISRC - використовуємо його, інакше Artist+Title
      const songKey = isrc ? `isrc:${isrc}` : `artist-title:${artist}|||${title}`;
      
      // Зберігаємо пісню (якщо вже є - перезаписуємо з тими ж даними)
      if (!songMap.has(songKey)) {
        songMap.set(songKey, { isrc, title, artist, album });
      }
    }
    
    console.log(`   📊 Found ${songMap.size} unique songs in this report`);
    
    if (songMap.size === 0) {
      return;
    }
    
    // Отримуємо всі існуючі пісні з бази даних для перевірки
    const existingSongs = await db.select().from(songs);
    const existingSongKeys = new Set<string>();
    
    for (const song of existingSongs) {
      const key = song.isrc 
        ? `isrc:${song.isrc}` 
        : `artist-title:${song.artist}|||${song.title}`;
      existingSongKeys.add(key);
    }
    
    console.log(`   📀 Total songs in database: ${existingSongs.length}`);
    
    // Визначаємо нові пісні
    const newSongs: Array<{ isrc: string | null; title: string; artist: string; album: string | null; firstSeenPeriod: string }> = [];
    
    for (const [songKey, songData] of Array.from(songMap.entries())) {
      if (!existingSongKeys.has(songKey)) {
        newSongs.push({
          ...songData,
          firstSeenPeriod: reportPeriod,
        });
      }
    }
    
    console.log(`   ✨ New songs to add: ${newSongs.length}`);
    
    // Зберігаємо нові пісні в базу даних
    if (newSongs.length > 0) {
      await db.insert(songs).values(newSongs);
      console.log(`   ✅ Successfully saved ${newSongs.length} new songs to database`);
      
      // Виводимо перші 10 нових пісень для логування
      const sampleSongs = newSongs.slice(0, 10).map(s => `${s.artist} - ${s.title}`);
      console.log(`   🎤 Sample new songs:`, sampleSongs);
    }
  } catch (error) {
    console.error('❌ Error saving songs:', error);
    // Не кидаємо помилку, щоб не зупинити обробку звіту
  }
}

/**
 * Парсити numeric value з різних форматів (string, number)
 * Handles: "1,234.56", "1 234.56", "1234.56", 1234.56
 * Returns: numeric string для PostgreSQL numeric type або null
 */
function parseNumericValue(value: any): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  
  // Якщо вже число - convert to string
  if (typeof value === 'number') {
    return value.toString();
  }
  
  // Якщо string - очищаємо і парсимо
  if (typeof value === 'string') {
    // Видаляємо пробіли, замінюємо коми на крапки
    const cleaned = value.trim().replace(/\s+/g, '').replace(/,/g, '.');
    
    // Перевіряємо чи це валідне число
    const parsed = parseFloat(cleaned);
    if (!isNaN(parsed) && isFinite(parsed)) {
      return parsed.toString();
    }
  }
  
  return null;
}

/**
 * Зберегти royalty дані з рядків звіту в базу даних
 * Використовує batch insert з chunking для performance
 * @param rows - Рядки з XLSX файлу
 * @param reportPeriod - Звітний період MM-YYYY
 * @param reportId - ID звіту в базі даних
 */
export async function saveRoyaltiesFromRows(
  rows: any[], 
  reportPeriod: string, 
  reportId: number
): Promise<void> {
  try {
    console.log('\n💰 Saving royalty data for period:', reportPeriod);
    
    // Створюємо масив royalty records
    const royaltyRecords: InsertRoyalty[] = [];
    
    for (const row of rows) {
      const artist = row['Artist']?.toString().trim();
      const title = row['Title']?.toString().trim();
      
      // Пропускаємо рядки без артиста або назви
      if (!artist || !title) {
        continue;
      }
      
      const isrc = row['ISRC']?.toString().trim() || null;
      const album = row['Album']?.toString().trim() || null;
      const service = row['Service']?.toString().trim() || 'Unknown';
      const country = row['Country']?.toString().trim() || null;
      const currency = row['Currency']?.toString().trim() || 'UAH';
      
      // Парсимо numeric values
      const quantityRaw = row['Quantity'];
      const pricePerUnitRaw = row['Price per unit for distributor'];
      const remunerationRaw = row['Remuneration of Licensor*'];
      
      const quantity = parseNumericValue(quantityRaw) || '0';
      const pricePerUnit = parseNumericValue(pricePerUnitRaw);
      const remuneration = parseNumericValue(remunerationRaw) || '0';
      
      royaltyRecords.push({
        reportId,
        artist,
        title,
        isrc,
        album,
        service,
        country,
        period: reportPeriod,
        quantity,
        pricePerUnit,
        pricePerUnitRaw: pricePerUnitRaw?.toString() || null,
        remuneration,
        remunerationRaw: remunerationRaw?.toString() || null,
        currency,
      });
    }
    
    console.log(`   📊 Total royalty records to save: ${royaltyRecords.length}`);
    
    if (royaltyRecords.length === 0) {
      return;
    }
    
    // Використовуємо transaction для атомарності
    // Спершу видаляємо існуючі records для цього reportId (idempotency)
    await db.transaction(async (tx) => {
      // Delete existing royalties для цього звіту (для reprocessing)
      await tx.delete(royalties).where(eq(royalties.reportId, reportId));
      console.log(`   🗑️  Deleted existing royalty records for report ${reportId}`);
      
      // Batch insert з chunking (500 rows per chunk)
      const chunkSize = 500;
      for (let i = 0; i < royaltyRecords.length; i += chunkSize) {
        const chunk = royaltyRecords.slice(i, i + chunkSize);
        await tx.insert(royalties).values(chunk);
        console.log(`   ✅ Inserted royalty chunk ${Math.floor(i / chunkSize) + 1}/${Math.ceil(royaltyRecords.length / chunkSize)} (${chunk.length} records)`);
      }
    });
    
    console.log(`   💾 Successfully saved ${royaltyRecords.length} royalty records to database`);
    
    // Statistics
    const uniqueServices = new Set(royaltyRecords.map(r => r.service)).size;
    const uniqueCountries = new Set(royaltyRecords.map(r => r.country).filter(Boolean)).size;
    console.log(`   📈 Stats: ${uniqueServices} services, ${uniqueCountries} countries`);
    
  } catch (error) {
    console.error('❌ Error saving royalties:', error);
    // Кидаємо помилку щоб звіт був marked as failed
    throw new Error(`Failed to save royalty data: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Асинхронна пауза для flush SSE events
 */
function yieldToEventLoop(): Promise<void> {
  return new Promise(resolve => setImmediate(resolve));
}

/**
 * Завантажити та розпарсити рядки з XLSX файлу
 * Виконує нормалізацію заголовків, знаходить правильний header row та валідує дані
 * @param fileBuffer - XLSX файл у вигляді буфера
 * @param progressCallback - Опціональний callback для передачі прогресу
 * @returns Масив нормалізованих рядків з даними
 */
export async function loadReportRows(
  fileBuffer: Buffer,
  progressCallback?: (progress: number, message: string) => void
): Promise<any[]> {
  progressCallback?.(0, 'Читання файлу...');
  await yieldToEventLoop();
  
  // Читаємо XLSX файл з додатковими опціями для сумісності
  const workbook = XLSX.read(fileBuffer, { 
    type: 'buffer',
    cellDates: true,
    cellNF: false,
    cellText: false,
    WTF: false,
  });
  
  console.log('Workbook read successfully, sheets:', workbook.SheetNames);
  progressCallback?.(5, 'Файл прочитано успішно');
  await yieldToEventLoop();
  
  // Беремо перший лист
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Файл не містить жодного листа');
  }
  
  const worksheet = workbook.Sheets[sheetName];
  
  // Спочатку спробуємо звичайний парсинг
  let rows = XLSX.utils.sheet_to_json(worksheet, {
    defval: '',
    blankrows: false,
  });
  
  // Нормалізуємо назви колонок для всіх рядків
  rows = rows.map(row => normalizeColumnHeaders(row));
  
  console.log('Parsed rows (attempt 1):', rows.length);
  if (rows.length > 0 && typeof rows[0] === 'object' && rows[0] !== null) {
    const firstRowKeys = Object.keys(rows[0] as Record<string, unknown>);
    console.log('First row columns (after normalization):', firstRowKeys);
    
    // ЗАВЖДИ перевіряємо чи всі обов'язкові колонки присутні
    const matchedRequiredColumns = REQUIRED_COLUMNS.filter(reqCol => firstRowKeys.includes(reqCol));
    const hasAllRequiredColumns = matchedRequiredColumns.length === REQUIRED_COLUMNS.length;
    
    console.log(`📊 Initial parse: Found ${matchedRequiredColumns.length}/${REQUIRED_COLUMNS.length} required columns`);
    
    // Якщо НЕ всі обов'язкові колонки присутні, шукаємо правильний рядок заголовків
    if (!hasAllRequiredColumns) {
      const missingInitial = REQUIRED_COLUMNS.filter(reqCol => !firstRowKeys.includes(reqCol));
      console.log(`⚠️  Missing ${missingInitial.length} required columns:`, missingInitial);
      console.log('🔍 Searching for correct header row...');
      
      let foundCorrectHeaders = false;
      
      // Спробуємо різні варіанти: пропустити 1-10 рядків
      for (let skipRows = 1; skipRows <= 10; skipRows++) {
        let testRows = XLSX.utils.sheet_to_json(worksheet, {
          defval: '',
          blankrows: false,
          range: skipRows,
        });
        
        // Нормалізуємо назви колонок для тестових рядків
        testRows = testRows.map(row => normalizeColumnHeaders(row));
        
        if (testRows.length > 0 && typeof testRows[0] === 'object' && testRows[0] !== null) {
          const testKeys = Object.keys(testRows[0] as Record<string, unknown>);
          
          // Перевіряємо точну відповідність всіх обов'язкових колонок
          const matchedColumns = REQUIRED_COLUMNS.filter(reqCol => testKeys.includes(reqCol));
          const matchPercentage = (matchedColumns.length / REQUIRED_COLUMNS.length) * 100;
          
          console.log(`   📊 Row ${skipRows}: ${matchedColumns.length}/${REQUIRED_COLUMNS.length} columns (${matchPercentage.toFixed(1)}%)`);
          
          // Вимагаємо 100% співпадіння
          if (matchedColumns.length === REQUIRED_COLUMNS.length) {
            console.log(`   ✅ PERFECT MATCH at row ${skipRows}!`);
            console.log('   📋 All required columns found:', matchedColumns);
            rows = testRows;
            foundCorrectHeaders = true;
            break;
          }
        }
      }
      
      if (!foundCorrectHeaders) {
        throw new Error(`Не вдалося знайти рядок з усіма ${REQUIRED_COLUMNS.length} обов'язковими колонками. Перевірте структуру файлу.`);
      }
    } else {
      console.log('✅ All required columns found in first row!');
    }
  }
  
  if (rows.length === 0) {
    throw new Error('Файл порожній або не містить даних');
  }
  
  progressCallback?.(10, `Розпарсено ${rows.length} рядків даних`);
  await yieldToEventLoop();
  
  // Валідація структури даних
  console.log('📋 Validating data structure...');
  console.log(`   Total data rows: ${rows.length}`);
  
  // Перевіряємо чи є значення в колонці Artist
  const rowsWithArtists = rows.filter(row => {
    const artistValue = (row as any)['Artist'];
    return artistValue && typeof artistValue === 'string' && artistValue.trim().length > 0;
  });
  
  console.log(`   Rows with Artist data: ${rowsWithArtists.length} / ${rows.length}`);
  
  if (rowsWithArtists.length === 0) {
    throw new Error('У звіті не знайдено жодного рядка з даними артистів в колонці "Artist"');
  }
  
  if (rowsWithArtists.length < rows.length) {
    console.log(`   ⚠️  Warning: ${rows.length - rowsWithArtists.length} rows without Artist data will be skipped`);
  }
  
  return rows;
}

/**
 * Словник синонімів для назв колонок
 * Мапує різні варіанти назв на канонічну назву
 */
const COLUMN_ALIASES: Record<string, string[]> = {
  'Partner': ['Partner'],
  'Service': ['Service'],
  'Country': ['Country'],
  'Period of sale': ['Period of sale'],
  'ISRC': ['ISRC'],
  'UPC': ['UPC'],
  'Artist': ['Artist'],
  'Title': ['Title'],
  'Album': ['Album'],
  'Type': ['Type'],
  'Quantity': ['Quantity'],
  'Price per unit for distributor': ['Price per unit for distributor'],
  'Remuneration of Licensor*': ['Remuneration of Licensor*', 'Net remuneration of Licensor*'],
  'Currency': ['Currency'],
};

/**
 * Маппінг колонок з англійських на українські
 */
const COLUMN_MAPPING: Record<string, string> = {
  'Partner': 'Партнер',
  'Service': 'Сервіс',
  'Album': 'Альбом',
  'Type': 'Тип',
  'Artist': 'Виконавець',
  'Title': 'Назва',
  'Quantity': 'Кількість',
  'Price per unit for distributor': 'Ціна за одиницю',
  'Remuneration of Licensor*': 'Винагорода нетто Ліцензіара',
  'Currency': 'валюта',
  'Period of sale': 'Звітний період',
  'Country': 'Країна',
  'ISRC': 'ISRC',
  'UPC': 'UPC',
};

/**
 * Всі обов'язкові колонки (14 штук), які повинні бути присутні в звіті
 */
const REQUIRED_COLUMNS = [
  'Partner',
  'Service',
  'Country',
  'Period of sale',
  'ISRC',
  'UPC',
  'Artist',
  'Title',
  'Album',
  'Type',
  'Quantity',
  'Price per unit for distributor',
  'Remuneration of Licensor*',
  'Currency',
];

/**
 * Нормалізує назви колонок - зіставляє синоніми до канонічних назв
 */
function normalizeColumnHeaders(row: any): any {
  const normalized: any = {};
  
  // Створюємо зворотній мапінг: alias -> canonical name
  const aliasToCanonical: Record<string, string> = {};
  for (const [canonical, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const alias of aliases) {
      aliasToCanonical[alias] = canonical;
    }
  }
  
  // Нормалізуємо кожну колонку
  for (const [key, value] of Object.entries(row)) {
    const canonicalName = aliasToCanonical[key] || key;
    normalized[canonicalName] = value;
  }
  
  return normalized;
}

/**
 * Порядок колонок у вихідному файлі
 */
const OUTPUT_COLUMNS_ORDER = [
  'Партнер',
  'Сервіс',
  'Альбом',
  'Тип',
  'Виконавець',
  'Назва',
  'Кількість',
  'Ціна за одиницю',
  'Винагорода нетто Ліцензіара',
  'валюта',
  'Звітний період',
  'Країна',
];

/**
 * Розділити рядок з кількома артистами на масив окремих артистів
 * Розділювачі: "/" та ","
 */
function splitArtists(artistString: string): string[] {
  // Розділяємо по "/" або ","
  const artists = artistString.split(/[\/,]/).map(name => name.trim()).filter(name => name.length > 0);
  
  return artists;
}

/**
 * Витягти ім'я артиста з рядка звіту
 */
function getArtistName(row: any): string | null {
  // Використовуємо колонку "Artist" для визначення артиста
  if (row['Artist'] && typeof row['Artist'] === 'string' && row['Artist'].trim().length > 0) {
    return normalizeArtistName(row['Artist']);
  }
  
  return null;
}

/**
 * Форматувати дату у формат MM-YYYY (для назв файлів)
 */
function formatDateToMMYYYY(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${month}-${year}`;
}

/**
 * Трансформувати рядок з англійськими колонками на український формат
 */
function transformRowToUkrainian(row: any): Record<string, any> {
  const transformedRow: Record<string, any> = {};
  
  // Перетворюємо тільки потрібні колонки згідно маппінгу
  for (const [englishCol, ukrainianCol] of Object.entries(COLUMN_MAPPING)) {
    if (row.hasOwnProperty(englishCol)) {
      let value = row[englishCol];
      
      // Спеціальна обробка для дат у колонці "Period of sale"
      if (englishCol === 'Period of sale') {
        if (value instanceof Date) {
          value = formatDateToMMYYYY(value);
        } else if (typeof value === 'string' && value.trim().length > 0) {
          // Замінюємо слеші на дефіси для консистентності
          value = value.trim().replace(/\//g, '-');
        }
      }
      
      transformedRow[ukrainianCol] = value;
    }
  }
  
  return transformedRow;
}

/**
 * Розділити звіт за артистами
 * Якщо у рядку кілька артистів (розділені "/" або ","), створюємо копію рядка для кожного артиста
 */
function splitReportByArtists(rows: any[]): Map<string, any[]> {
  const artistsMap = new Map<string, any[]>();
  
  for (const row of rows) {
    // Отримуємо оригінальний рядок артистів
    const artistString = row['Artist'];
    
    if (!artistString || typeof artistString !== 'string' || artistString.trim().length === 0) {
      continue; // Пропускаємо рядки без артиста
    }
    
    // Розділяємо на окремих артистів
    const artists = splitArtists(artistString);
    
    if (artists.length === 0) {
      continue; // Пропускаємо порожні рядки
    }
    
    // Для кожного артиста створюємо копію рядка
    for (const artist of artists) {
      const normalizedArtist = normalizeArtistName(artist);
      
      if (!normalizedArtist) {
        continue;
      }
      
      // Створюємо копію рядка з оновленим полем Artist
      const rowCopy = { ...row, Artist: artist };
      
      if (!artistsMap.has(normalizedArtist)) {
        artistsMap.set(normalizedArtist, []);
      }
      
      artistsMap.get(normalizedArtist)!.push(rowCopy);
    }
  }
  
  return artistsMap;
}

/**
 * Створити XLS файл для артиста з українськими заголовками
 */
function createArtistXLSFile(rows: any[]): Buffer {
  // Трансформуємо всі рядки на український формат
  const transformedRows = rows.map(row => transformRowToUkrainian(row));
  
  // Створюємо worksheet з правильним порядком колонок
  const worksheet = XLSX.utils.json_to_sheet(transformedRows, {
    header: OUTPUT_COLUMNS_ORDER,
  });
  
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
  
  // Генеруємо XLS файл (BIFF8 format для сумісності)
  const buffer = XLSX.write(workbook, {
    type: 'buffer',
    bookType: 'xls',
  });
  
  return Buffer.from(buffer);
}

/**
 * Головна функція обробки звіту
 * @param fileBuffer - XLSX файл у вигляді буфера
 * @param reportPeriod - Звітний період у форматі MM-YYYY (вказаний користувачем)
 * @param originalFileName - Назва оригінального файлу (опціонально)
 * @param saveOriginal - Чи зберігати оригінальний XLSX файл на Google Drive (за замовчуванням true)
 * @param progressCallback - Callback функція для передачі прогресу (прогрес від 0 до 100, повідомлення)
 */
export async function processReport(
  fileBuffer: Buffer, 
  reportPeriod: string, 
  reportId: number,
  originalFileName?: string, 
  saveOriginal: boolean = true,
  progressCallback?: (progress: number, message: string) => void
): Promise<ProcessResult> {
  try {
    console.log('Starting report processing, file size:', fileBuffer.length, 'bytes');
    
    // Використовуємо shared функцію для парсингу XLSX
    const rows = await loadReportRows(fileBuffer, progressCallback);
    
    // Використовуємо вказаний користувачем період замість автоматичного визначення
    console.log('Using user-specified reportPeriod:', reportPeriod);
    
    // Зберігаємо оригінальний XLSX файл на Google Drive (якщо потрібно)
    let originalFileId: string | undefined;
    let savedOriginalFileName: string | undefined;
    
    if (saveOriginal) {
      try {
        const originalFolderId = await getOrCreateOriginalReportsFolder();
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const baseName = originalFileName ? originalFileName.replace(/\.xlsx?$/i, '') : 'Report';
        savedOriginalFileName = `${baseName}_${reportPeriod}_${timestamp}.xlsx`;
        
        const { fileId } = await uploadFileToFolder(
          originalFolderId,
          savedOriginalFileName,
          fileBuffer,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        
        originalFileId = fileId;
        console.log(`Original XLSX saved to Google Drive: ${savedOriginalFileName} (${originalFileId})`);
      } catch (error) {
        console.error('Failed to save original XLSX file:', error);
        // Продовжуємо обробку навіть якщо не вдалося зберегти оригінал
      }
    }
    
    // Розділяємо звіт за артистами
    const artistsMap = splitReportByArtists(rows);
    
    progressCallback?.(15, `Знайдено ${artistsMap.size} артистів`);
    await yieldToEventLoop();
    
    // Детальна статистика обробки
    console.log('\n🎯 ARTIST PROCESSING STATISTICS:');
    console.log(`   📊 Total data rows processed: ${rows.length}`);
    console.log(`   👤 Unique artists found: ${artistsMap.size}`);
    
    // Підрахунок рядків з мульти-артистами
    let multiArtistRowCount = 0;
    let totalRowsAfterSplit = 0;
    
    for (const [artistName, artistRows] of Array.from(artistsMap.entries())) {
      totalRowsAfterSplit += artistRows.length;
    }
    
    // Якщо загальна кількість рядків після розділення більша ніж початкова,
    // значить були мульти-артисти
    if (totalRowsAfterSplit > rows.length) {
      multiArtistRowCount = totalRowsAfterSplit - rows.length;
      console.log(`   🎵 Multi-artist songs: ${multiArtistRowCount} duplicate rows created`);
    }
    
    console.log(`   📝 Total rows after artist split: ${totalRowsAfterSplit}`);
    console.log(`   🎤 Top 10 artists:`, Array.from(artistsMap.keys()).slice(0, 10));
    console.log('');
    
    if (artistsMap.size === 0) {
      throw new Error('У звіті не знайдено жодного артиста');
    }
    
    // Зберігаємо інформацію про пісні в базу даних
    await saveSongsFromRows(rows, reportPeriod);
    
    // Зберігаємо royalty дані в базу даних
    await saveRoyaltiesFromRows(rows, reportPeriod, reportId);
    
    // Прогрес буде від 20% до 100% на основі оброблених артистів
    const progressStart = 20;
    const progressRange = 80; // 100% - 20%
    let processedArtistsCount = 0;
    const totalArtists = artistsMap.size;
    
    const results: ArtistReportResult[] = [];
    
    // Функція для обробки одного артиста
    const processArtist = async (artistName: string, artistRows: any[]): Promise<ArtistReportResult> => {
      try {
        // Створюємо назву файлу у форматі [ім'я артиста MM-YYYY]
        let fileName = artistName;
        if (reportPeriod) {
          fileName = `${artistName} ${reportPeriod}`;
        }
        fileName += '.xls';
        
        // Генеруємо XLS файл
        const xlsBuffer = createArtistXLSFile(artistRows);
        
        // Отримуємо або створюємо папку артиста на Google Drive
        const folderId = await getOrCreateArtistFolder(artistName);
        
        // Завантажуємо файл на Google Drive
        const { fileId, webViewLink } = await uploadFileToFolder(
          folderId,
          fileName,
          xlsBuffer
        );
        
        // Отримуємо посилання на папку
        const folderLink = await getFolderLink(folderId);
        
        // Оновлюємо прогрес після кожного артиста
        processedArtistsCount++;
        const currentProgress = progressStart + (processedArtistsCount / totalArtists) * progressRange;
        progressCallback?.(
          Math.round(currentProgress), 
          `Оброблено ${processedArtistsCount} з ${totalArtists} артистів`
        );
        await yieldToEventLoop();
        
        console.log(`✅ [${processedArtistsCount}/${totalArtists}] ${artistName}: ${artistRows.length} рядків`);
        
        return {
          artistName,
          fileName,
          rowCount: artistRows.length,
          googleDriveFolderId: folderId,
          googleDriveFileId: fileId,
          googleDriveLink: folderLink,
          success: true,
        };
      } catch (error) {
        console.error(`❌ Error processing artist ${artistName}:`, error);
        
        // Оновлюємо прогрес навіть при помилці
        processedArtistsCount++;
        const currentProgress = progressStart + (processedArtistsCount / totalArtists) * progressRange;
        progressCallback?.(
          Math.round(currentProgress), 
          `Оброблено ${processedArtistsCount} з ${totalArtists} артистів`
        );
        await yieldToEventLoop();
        
        return {
          artistName,
          fileName: `${artistName}.xls`,
          rowCount: artistRows.length,
          success: false,
          error: error instanceof Error ? error.message : 'Невідома помилка',
        };
      }
    };
    
    // Обробляємо артистів паралельно групами по 20
    const BATCH_SIZE = 20;
    const artistEntries = Array.from(artistsMap.entries());
    
    console.log(`\n🚀 Starting parallel processing: ${totalArtists} artists in batches of ${BATCH_SIZE}`);
    
    for (let i = 0; i < artistEntries.length; i += BATCH_SIZE) {
      const batch = artistEntries.slice(i, i + BATCH_SIZE);
      const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
      const totalBatches = Math.ceil(artistEntries.length / BATCH_SIZE);
      
      console.log(`📦 Processing batch ${batchNumber}/${totalBatches} (${batch.length} artists)...`);
      
      // Обробляємо всіх артистів в батчі паралельно
      const batchResults = await Promise.all(
        batch.map(([artistName, artistRows]) => processArtist(artistName, artistRows))
      );
      
      results.push(...batchResults);
    }
    
    const successfulResults = results.filter(r => r.success);
    
    progressCallback?.(100, 'Обробка завершена');
    await yieldToEventLoop();
    
    return {
      success: true,
      totalArtists: artistsMap.size,
      processedArtists: successfulResults.length,
      results,
      reportPeriod: reportPeriod, // Завжди буде вказано користувачем
      originalFileId,
      originalFileName: savedOriginalFileName,
    };
  } catch (error) {
    console.error('Error processing report:', error);
    throw error;
  }
}
