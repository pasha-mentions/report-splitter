import type { Express } from "express";
import { createServer, type Server } from "http";
import multer from "multer";
import { processReport, loadReportRows, saveSongsFromRows } from "./lib/reportProcessor";
import { deleteFile, deleteMultipleFiles, downloadFile } from "./lib/googleDrive";
import { db } from "./db";
import { reports, artistReports, songs, royalties } from "@shared/schema";
import { eq, desc, isNotNull, sql, and, like, sum, count, countDistinct, gte, lte } from "drizzle-orm";

// Налаштування multer для завантаження файлів у пам'ять
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
  fileFilter: (req, file, cb) => {
    // Перевіряємо тип файлу
    const allowedMimes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
      'application/vnd.ms-excel', // .xls
    ];
    
    const allowedExtensions = ['.xlsx', '.xls'];
    const hasValidMime = allowedMimes.includes(file.mimetype);
    const hasValidExtension = allowedExtensions.some(ext => 
      file.originalname.toLowerCase().endsWith(ext)
    );
    
    if (hasValidMime || hasValidExtension) {
      cb(null, true);
    } else {
      cb(new Error('Тільки XLSX та XLS файли дозволені'));
    }
  },
});

/**
 * Helper Functions для Royalty Metrics
 */

/**
 * Парсить "MM-YYYY" формат у { month, year }
 * @param period - Період у форматі "MM-YYYY"
 * @returns { month, year } або null якщо формат невірний
 */
function parseReportPeriod(period: string): { month: number; year: number } | null {
  const match = period.match(/^(\d{2})-(\d{4})$/);
  if (!match) return null;
  return {
    month: parseInt(match[1], 10),
    year: parseInt(match[2], 10),
  };
}

/**
 * Конвертує період в числове значення для сортування
 * @param period - Період у форматі "MM-YYYY"
 * @returns Числове значення (year * 100 + month)
 */
function periodToNumeric(period: string): number {
  const parsed = parseReportPeriod(period);
  if (!parsed) return 0;
  return parsed.year * 100 + parsed.month; // "01-2024" → 202401
}

/**
 * Витягує рік з періоду
 * @param period - Період у форматі "MM-YYYY"
 * @returns Рік як рядок
 */
function extractYear(period: string): string {
  return period.substring(3, 7); // "01-2024" → "2024"
}

export async function registerRoutes(app: Express): Promise<Server> {
  /**
   * POST /api/upload-report
   * Завантажити та обробити місячний звіт з підтримкою Server-Sent Events (SSE)
   */
  app.post('/api/upload-report', upload.single('report'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          message: 'Файл не завантажено',
        });
      }

      // Отримуємо місяць та рік з форми
      const monthRaw = req.body.month;
      const yearRaw = req.body.year;
      
      // Перевіряємо, що це рядки (не масиви або інші типи)
      if (typeof monthRaw !== 'string' || typeof yearRaw !== 'string') {
        return res.status(400).json({
          message: 'Невірний формат періоду',
        });
      }
      
      // Нормалізуємо
      const month = monthRaw.trim();
      const year = yearRaw.trim();
      
      if (!month || !year) {
        return res.status(400).json({
          message: 'Звітний період не вказано',
        });
      }
      
      // Валідація місяця (01-12)
      const validMonths = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
      if (!validMonths.includes(month)) {
        return res.status(400).json({
          message: 'Невірний місяць. Дозволені значення: 01-12',
        });
      }
      
      // Валідація року (4 цифри, розумний діапазон)
      const yearNum = parseInt(year, 10);
      if (!/^\d{4}$/.test(year) || yearNum < 2020 || yearNum > 2100) {
        return res.status(400).json({
          message: 'Невірний рік. Дозволені значення: 2020-2100',
        });
      }
      
      // Формуємо період у форматі MM-YYYY
      const reportPeriod = `${month}-${year}`;

      // Встановлюємо заголовки для Server-Sent Events
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      // Keepalive механізм - відправляємо коментар кожні 10 секунд щоб з'єднання не обривалось
      const keepaliveInterval = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 10000);

      // Очищаємо keepalive при закритті з'єднання
      req.on('close', () => {
        clearInterval(keepaliveInterval);
      });

      // Створюємо запис в БД ПЕРЕД обробкою зі статусом "processing"
      const [report] = await db.insert(reports).values({
        fileName: req.file.originalname,
        totalArtists: 0,
        processedArtists: 0,
        reportPeriod: reportPeriod,
        status: 'processing',
      }).returning();

      console.log(`Created report record #${report.id} with status 'processing'`);

      // Функція для відправки SSE події
      const sendProgress = (progress: number, message: string) => {
        res.write(`data: ${JSON.stringify({ type: 'progress', progress, message })}\n\n`);
      };

      let processResult;
      let finalStatus: string;
      let processingError: Error | null = null;
      
      try {
        // Обробляємо звіт з callback для прогресу
        processResult = await processReport(
          req.file.buffer, 
          reportPeriod,
          report.id, // reportId для збереження royalties
          req.file.originalname, 
          true, 
          sendProgress
        );
        
        // Визначаємо фінальний статус
        if (processResult.success && processResult.processedArtists === processResult.totalArtists) {
          finalStatus = 'success';
        } else if (processResult.processedArtists > 0) {
          finalStatus = 'partial';
        } else {
          finalStatus = 'failed';
        }
        
        // Оновлюємо запис звіту з результатами
        await db.update(reports)
          .set({
            originalFileId: processResult.originalFileId || null,
            originalFileName: processResult.originalFileName || null,
            totalArtists: processResult.totalArtists,
            processedArtists: processResult.processedArtists,
            status: finalStatus,
            errorMessage: finalStatus === 'success' ? null : (processResult.error || null),
          })
          .where(eq(reports.id, report.id));

        // Зберігаємо деталі по кожному артисту
        if (processResult.results.length > 0) {
          await db.insert(artistReports).values(
            processResult.results.map(result => ({
              reportId: report.id,
              artistName: result.artistName,
              fileName: result.fileName,
              rowCount: result.rowCount,
              googleDriveFolderId: result.googleDriveFolderId || null,
              googleDriveFileId: result.googleDriveFileId || null,
              googleDriveLink: result.googleDriveLink || null,
              success: result.success,
              error: result.error || null,
            }))
          );
        }

        console.log(`Report #${report.id} completed with status '${finalStatus}'`);
        
      } catch (error) {
        console.error('Error during report processing:', error);
        processingError = error instanceof Error ? error : new Error('Помилка обробки файлу');

        // Оновлюємо статус на 'failed' та зберігаємо повідомлення про помилку
        await db.update(reports)
          .set({
            status: 'failed',
            errorMessage: processingError.message,
          })
          .where(eq(reports.id, report.id));

        console.log(`Report #${report.id} failed with error: ${processingError.message}`);
      } finally {
        // Завжди очищаємо keepalive після обробки
        clearInterval(keepaliveInterval);
      }

      // Відправляємо фінальний результат ЗА МЕЖАМИ try-catch обробки
      // щоб помилки SSE не впливали на статус звіту в БД
      try {
        if (processingError) {
          // Відправляємо подію з помилкою
          res.write(`data: ${JSON.stringify({ 
            type: 'error', 
            message: processingError.message, 
            reportId: report.id 
          })}\n\n`);
        } else if (processResult) {
          // Відправляємо фінальну подію з результатом
          res.write(`data: ${JSON.stringify({ 
            type: 'complete', 
            processResult: {
              ...processResult,
              reportId: report.id,
            }
          })}\n\n`);
        }
      } catch (sseError) {
        // Ігноруємо помилки SSE - звіт вже збережений в БД
        console.warn('SSE write error (ignored):', sseError);
      } finally {
        res.end();
      }
    } catch (error) {
      console.error('Critical error in upload endpoint:', error);
      
      const errorMessage = error instanceof Error 
        ? error.message 
        : 'Критична помилка обробки файлу';

      // Відправляємо подію з помилкою якщо навіть запис в БД не вдався
      res.write(`data: ${JSON.stringify({ type: 'error', message: errorMessage })}\n\n`);
      res.end();
    }
  });

  /**
   * GET /api/reports
   * Отримати список всіх звітів
   */
  app.get('/api/reports', async (req, res) => {
    try {
      const allReports = await db
        .select()
        .from(reports)
        .orderBy(desc(reports.uploadDate));

      return res.status(200).json(allReports);
    } catch (error) {
      console.error('Error fetching reports:', error);
      return res.status(500).json({
        message: 'Помилка отримання звітів',
      });
    }
  });

  /**
   * GET /api/reports/:id
   * Отримати деталі конкретного звіту з артистами
   */
  app.get('/api/reports/:id', async (req, res) => {
    try {
      const reportId = parseInt(req.params.id);
      
      if (isNaN(reportId)) {
        return res.status(400).json({
          message: 'Невірний ID звіту',
        });
      }

      const [report] = await db
        .select()
        .from(reports)
        .where(eq(reports.id, reportId));

      if (!report) {
        return res.status(404).json({
          message: 'Звіт не знайдено',
        });
      }

      const artists = await db
        .select()
        .from(artistReports)
        .where(eq(artistReports.reportId, reportId));

      return res.status(200).json({
        ...report,
        artists,
      });
    } catch (error) {
      console.error('Error fetching report details:', error);
      return res.status(500).json({
        message: 'Помилка отримання деталей звіту',
      });
    }
  });

  /**
   * POST /api/reports/:id/reprocess
   * Перезаписати звіт - завантажити оригінальний XLSX та обробити знову
   */
  app.post('/api/reports/:id/reprocess', async (req, res) => {
    try {
      const reportId = parseInt(req.params.id);
      
      if (isNaN(reportId)) {
        return res.status(400).json({
          message: 'Невірний ID звіту',
        });
      }

      // Отримуємо звіт з БД
      const [report] = await db
        .select()
        .from(reports)
        .where(eq(reports.id, reportId));

      if (!report) {
        return res.status(404).json({
          message: 'Звіт не знайдено',
        });
      }

      if (!report.originalFileId) {
        return res.status(400).json({
          message: 'Оригінальний файл не збережено',
        });
      }

      // Завантажуємо оригінальний XLSX з Google Drive
      let originalFileBuffer: Buffer;
      try {
        originalFileBuffer = await downloadFile(report.originalFileId);
        console.log('Downloaded original XLSX file:', report.originalFileName);
      } catch (error) {
        console.error('Error downloading original file:', error);
        return res.status(500).json({
          message: 'Помилка завантаження оригінального файлу',
        });
      }

      // Отримуємо всі artist reports для видалення старих файлів
      const artists = await db
        .select()
        .from(artistReports)
        .where(eq(artistReports.reportId, reportId));

      // Видаляємо старі XLS файли артистів з Google Drive
      const fileIdsToDelete: string[] = [];
      for (const artist of artists) {
        if (artist.googleDriveFileId) {
          fileIdsToDelete.push(artist.googleDriveFileId);
        }
      }

      if (fileIdsToDelete.length > 0) {
        try {
          await deleteMultipleFiles(fileIdsToDelete);
          console.log(`Deleted ${fileIdsToDelete.length} old XLS files`);
        } catch (error) {
          console.error('Error deleting old files:', error);
          // Продовжуємо навіть якщо видалення не вдалося
        }
      }

      // Видаляємо старі artist reports з БД
      await db.delete(artistReports).where(eq(artistReports.reportId, reportId));

      // Обробляємо звіт знову (без збереження нового оригіналу - використовуємо існуючий)
      const reportPeriod = report.reportPeriod || 'Unknown';
      
      let processResult;
      try {
        processResult = await processReport(originalFileBuffer, reportPeriod, reportId, report.fileName, false);
      } catch (processingError) {
        // Обробка помилки при reprocess
        const errorMessage = processingError instanceof Error 
          ? processingError.message 
          : 'Помилка повторної обробки файлу';
        
        console.error(`Reprocess failed for report #${reportId}:`, errorMessage);
        
        // Зберігаємо помилку в БД
        await db.update(reports)
          .set({
            status: 'failed',
            errorMessage: errorMessage,
            processedArtists: 0,
          })
          .where(eq(reports.id, reportId));
        
        return res.status(500).json({
          message: errorMessage,
        });
      }

      // Визначаємо фінальний статус
      const finalStatus = processResult.success && processResult.processedArtists === processResult.totalArtists
        ? 'success'
        : processResult.processedArtists > 0
        ? 'partial'
        : 'failed';

      // Оновлюємо звіт в БД
      await db.update(reports)
        .set({
          totalArtists: processResult.totalArtists,
          processedArtists: processResult.processedArtists,
          status: finalStatus,
          errorMessage: finalStatus === 'success' ? null : (processResult.error || null),
        })
        .where(eq(reports.id, reportId));

      // Зберігаємо нові artist reports
      if (processResult.results.length > 0) {
        await db.insert(artistReports).values(
          processResult.results.map(result => ({
            reportId: reportId,
            artistName: result.artistName,
            fileName: result.fileName,
            rowCount: result.rowCount,
            googleDriveFolderId: result.googleDriveFolderId || null,
            googleDriveFileId: result.googleDriveFileId || null,
            googleDriveLink: result.googleDriveLink || null,
            success: result.success,
            error: result.error || null,
          }))
        );
      }

      return res.status(200).json({
        message: 'Звіт успішно перезаписано',
        processResult: {
          ...processResult,
          reportId: report.id,
        },
      });
    } catch (error) {
      console.error('Error reprocessing report:', error);
      return res.status(500).json({
        message: 'Помилка перезапису звіту',
      });
    }
  });

  /**
   * POST /api/reports/:id/clear-files
   * Очистити файли зв обірваного звіту з Google Drive, але залишити запис в БД
   * Використовується для failed/partial звітів
   */
  app.post('/api/reports/:id/clear-files', async (req, res) => {
    try {
      const reportId = parseInt(req.params.id);
      
      if (isNaN(reportId)) {
        return res.status(400).json({
          message: 'Невірний ID звіту',
        });
      }

      // Отримуємо звіт з БД
      const [report] = await db
        .select()
        .from(reports)
        .where(eq(reports.id, reportId));

      if (!report) {
        return res.status(404).json({
          message: 'Звіт не знайдено',
        });
      }

      // Дозволяємо очищення тільки для failed/partial звітів
      // Блокуємо processing щоб уникнути race condition з фоновою обробкою
      if (report.status === 'success') {
        return res.status(400).json({
          message: 'Неможливо очистити файли успішно обробленого звіту',
        });
      }
      
      if (report.status === 'processing') {
        return res.status(400).json({
          message: 'Неможливо очистити файли звіту, який ще обробляється. Дочекайтеся завершення обробки.',
        });
      }

      // Отримуємо всі artist reports для видалення файлів
      const artists = await db
        .select()
        .from(artistReports)
        .where(eq(artistReports.reportId, reportId));

      // Збираємо всі file ID для видалення
      const fileIdsToDelete: string[] = [];
      
      // Додаємо XLS файли артистів
      for (const artist of artists) {
        if (artist.googleDriveFileId) {
          fileIdsToDelete.push(artist.googleDriveFileId);
        }
      }
      
      // Додаємо оригінальний XLSX файл
      if (report.originalFileId) {
        fileIdsToDelete.push(report.originalFileId);
      }

      // Видаляємо файли з Google Drive
      if (fileIdsToDelete.length > 0) {
        try {
          await deleteMultipleFiles(fileIdsToDelete);
          console.log(`Cleared ${fileIdsToDelete.length} files from Google Drive for report #${reportId}`);
        } catch (error) {
          console.error('Error deleting files from Google Drive:', error);
          return res.status(500).json({
            message: 'Помилка видалення файлів з Google Drive',
          });
        }
      }

      // Оновлюємо запис звіту - очищаємо Drive ID та скидаємо лічильник
      await db.update(reports)
        .set({
          originalFileId: null,
          originalFileName: null,
          processedArtists: 0,
        })
        .where(eq(reports.id, reportId));

      // Оновлюємо artist reports - очищаємо Drive ID
      await db.update(artistReports)
        .set({
          googleDriveFolderId: null,
          googleDriveFileId: null,
          googleDriveLink: null,
        })
        .where(eq(artistReports.reportId, reportId));

      console.log(`Cleared files for report #${reportId}, record remains in DB`);

      return res.status(200).json({
        message: 'Файли успішно видалено з Google Drive',
      });
    } catch (error) {
      console.error('Error clearing report files:', error);
      return res.status(500).json({
        message: 'Помилка очищення файлів',
      });
    }
  });

  /**
   * DELETE /api/reports/:id
   * Видалити звіт та всі пов'язані файли з Google Drive
   */
  app.delete('/api/reports/:id', async (req, res) => {
    try {
      const reportId = parseInt(req.params.id);
      
      if (isNaN(reportId)) {
        return res.status(400).json({
          message: 'Невірний ID звіту',
        });
      }

      // Отримуємо звіт з БД
      const [report] = await db
        .select()
        .from(reports)
        .where(eq(reports.id, reportId));

      if (!report) {
        return res.status(404).json({
          message: 'Звіт не знайдено',
        });
      }

      // Отримуємо всі artist reports для видалення файлів
      const artists = await db
        .select()
        .from(artistReports)
        .where(eq(artistReports.reportId, reportId));

      // Збираємо всі file ID для видалення
      const fileIdsToDelete: string[] = [];
      
      // Додаємо XLS файли артистів
      for (const artist of artists) {
        if (artist.googleDriveFileId) {
          fileIdsToDelete.push(artist.googleDriveFileId);
        }
      }
      
      // Додаємо оригінальний XLSX файл
      if (report.originalFileId) {
        fileIdsToDelete.push(report.originalFileId);
      }

      // Видаляємо файли з Google Drive
      if (fileIdsToDelete.length > 0) {
        try {
          await deleteMultipleFiles(fileIdsToDelete);
          console.log(`Deleted ${fileIdsToDelete.length} files from Google Drive`);
        } catch (error) {
          console.error('Error deleting files from Google Drive:', error);
          // Продовжуємо навіть якщо видалення з Drive не вдалося
        }
      }

      // Видаляємо запис з БД (cascade видалить і artist_reports)
      await db.delete(reports).where(eq(reports.id, reportId));

      return res.status(200).json({
        message: 'Звіт успішно видалено',
      });
    } catch (error) {
      console.error('Error deleting report:', error);
      return res.status(500).json({
        message: 'Помилка видалення звіту',
      });
    }
  });

  /**
   * Функція для правильного сортування періодів у форматі MM-YYYY
   */
  function sortPeriods(a: string, b: string): number {
    const [aMonth, aYear] = a.split('-').map(Number);
    const [bMonth, bYear] = b.split('-').map(Number);
    
    if (aYear !== bYear) {
      return aYear - bYear;
    }
    return aMonth - bMonth;
  }

  /**
   * GET /api/analytics/artist-trends
   * Отримати історію кількості унікальних артистів по періодах
   */
  app.get('/api/analytics/artist-trends', async (req, res) => {
    try {
      // Отримуємо всі успішні звіти
      const allReports = await db
        .select({
          id: reports.id,
          reportPeriod: reports.reportPeriod,
          status: reports.status,
        })
        .from(reports)
        .where(eq(reports.status, 'success'));

      if (allReports.length === 0) {
        return res.status(200).json([]);
      }

      // Отримуємо всіх артистів одним запитом
      const reportIds = allReports.map(r => r.id);
      const allArtists = await db
        .select({
          reportId: artistReports.reportId,
          artistName: artistReports.artistName,
        })
        .from(artistReports)
        .where(eq(artistReports.reportId, reportIds[0]));

      // Якщо більше одного звіту, отримуємо решту артистів
      const artistsByReport = new Map<number, string[]>();
      
      if (reportIds.length > 1) {
        // Отримуємо всіх артистів одним запитом через IN
        const artists = await db
          .select({
            reportId: artistReports.reportId,
            artistName: artistReports.artistName,
          })
          .from(artistReports);

        // Групуємо за reportId
        artists.forEach(a => {
          if (!artistsByReport.has(a.reportId)) {
            artistsByReport.set(a.reportId, []);
          }
          artistsByReport.get(a.reportId)!.push(a.artistName);
        });
      } else {
        artistsByReport.set(reportIds[0], allArtists.map(a => a.artistName));
      }

      // Групуємо по періодах і підраховуємо унікальних артистів
      const periodMap = new Map<string, Set<string>>();

      for (const report of allReports) {
        const period = report.reportPeriod || 'Unknown';
        
        if (!periodMap.has(period)) {
          periodMap.set(period, new Set());
        }

        const reportArtists = artistsByReport.get(report.id) || [];
        const artistSet = periodMap.get(period)!;
        reportArtists.forEach(a => artistSet.add(a));
      }

      // Формуємо результат з правильним сортуванням
      const trends = Array.from(periodMap.entries())
        .map(([period, artistSet]) => ({
          period,
          artistCount: artistSet.size,
        }))
        .sort((a, b) => sortPeriods(a.period, b.period));

      return res.status(200).json(trends);
    } catch (error) {
      console.error('Error fetching artist trends:', error);
      return res.status(500).json({
        message: 'Помилка отримання аналітики',
      });
    }
  });

  /**
   * GET /api/analytics/artist-churn/:period
   * Детальний аналіз приросту/відтоку артистів за період
   */
  app.get('/api/analytics/artist-churn/:period', async (req, res) => {
    try {
      const currentPeriod = req.params.period;

      // Отримуємо всі періоди для пошуку попереднього
      const allPeriods = await db
        .selectDistinct({ reportPeriod: reports.reportPeriod })
        .from(reports)
        .where(eq(reports.status, 'success'));

      const periods = allPeriods
        .map(p => p.reportPeriod)
        .filter((p): p is string => p !== null)
        .sort(sortPeriods);

      const currentIndex = periods.indexOf(currentPeriod);
      
      if (currentIndex === -1) {
        return res.status(404).json({
          message: 'Період не знайдено',
        });
      }

      // Отримуємо звіти поточного та попереднього періодів одразу
      const periodsToFetch = currentIndex === 0 
        ? [currentPeriod]
        : [currentPeriod, periods[currentIndex - 1]];

      const relevantReports = await db
        .select({ id: reports.id, reportPeriod: reports.reportPeriod })
        .from(reports)
        .where(eq(reports.status, 'success'));

      const reportsByPeriod = new Map<string, number[]>();
      relevantReports.forEach(r => {
        if (r.reportPeriod && periodsToFetch.includes(r.reportPeriod)) {
          if (!reportsByPeriod.has(r.reportPeriod)) {
            reportsByPeriod.set(r.reportPeriod, []);
          }
          reportsByPeriod.get(r.reportPeriod)!.push(r.id);
        }
      });

      // Отримуємо всіх артистів одним запитом
      const allArtists = await db
        .select({
          reportId: artistReports.reportId,
          artistName: artistReports.artistName,
        })
        .from(artistReports);

      // Групуємо артистів за періодами
      const currentReportIds = reportsByPeriod.get(currentPeriod) || [];
      const currentArtistsSet = new Set<string>();
      
      allArtists.forEach(a => {
        if (currentReportIds.includes(a.reportId)) {
          currentArtistsSet.add(a.artistName);
        }
      });

      // Якщо це перший період - всі артисти нові
      if (currentIndex === 0) {
        return res.status(200).json({
          currentPeriod,
          previousPeriod: null,
          newArtists: Array.from(currentArtistsSet).sort(),
          lostArtists: [],
          retainedArtists: [],
          totalCurrent: currentArtistsSet.size,
          totalPrevious: 0,
        });
      }

      // Отримуємо артистів попереднього періоду
      const previousPeriod = periods[currentIndex - 1];
      const previousReportIds = reportsByPeriod.get(previousPeriod) || [];
      const previousArtistsSet = new Set<string>();

      allArtists.forEach(a => {
        if (previousReportIds.includes(a.reportId)) {
          previousArtistsSet.add(a.artistName);
        }
      });

      // Аналізуємо зміни
      const newArtists: string[] = [];
      const lostArtists: string[] = [];
      const retainedArtists: string[] = [];

      // Нові артисти: є в поточному, але немає в попередньому
      currentArtistsSet.forEach(artist => {
        if (previousArtistsSet.has(artist)) {
          retainedArtists.push(artist);
        } else {
          newArtists.push(artist);
        }
      });

      // Втрачені артисти: були в попередньому, але немає в поточному
      previousArtistsSet.forEach(artist => {
        if (!currentArtistsSet.has(artist)) {
          lostArtists.push(artist);
        }
      });

      return res.status(200).json({
        currentPeriod,
        previousPeriod,
        newArtists: newArtists.sort(),
        lostArtists: lostArtists.sort(),
        retainedArtists: retainedArtists.sort(),
        totalCurrent: currentArtistsSet.size,
        totalPrevious: previousArtistsSet.size,
      });
    } catch (error) {
      console.error('Error fetching artist churn:', error);
      return res.status(500).json({
        message: 'Помилка аналізу зміни артистів',
      });
    }
  });

  /**
   * GET /api/analytics/song-trends
   * Отримати історію кількості нових пісень по періодах
   */
  app.get('/api/analytics/song-trends', async (req, res) => {
    try {
      // Отримуємо всі пісні з бази даних
      const allSongs = await db
        .select({
          firstSeenPeriod: songs.firstSeenPeriod,
        })
        .from(songs);

      if (allSongs.length === 0) {
        return res.status(200).json([]);
      }

      // Групуємо пісні за періодом першої появи
      const periodMap = new Map<string, number>();

      for (const song of allSongs) {
        const period = song.firstSeenPeriod;
        periodMap.set(period, (periodMap.get(period) || 0) + 1);
      }

      // Формуємо результат з правильним сортуванням
      const trends = Array.from(periodMap.entries())
        .map(([period, songCount]) => ({
          period,
          songCount,
        }))
        .sort((a, b) => sortPeriods(a.period, b.period));

      return res.status(200).json(trends);
    } catch (error) {
      console.error('Error fetching song trends:', error);
      return res.status(500).json({
        message: 'Помилка отримання аналітики пісень',
      });
    }
  });

  /**
   * GET /api/analytics/overview
   * Отримати загальну статистику платформи
   * Query params: startPeriod (MM-YYYY), endPeriod (MM-YYYY) - optional period filter
   */
  app.get('/api/analytics/overview', async (req, res) => {
    try {
      const { startPeriod, endPeriod } = req.query as { startPeriod?: string; endPeriod?: string };
      
      // Helper to convert MM-YYYY to comparable format YYYYMM (numeric for proper comparison)
      const toComparable = (period: string) => {
        const [month, year] = period.split('-');
        return `${year}${month}`;
      };

      let artistCount: { count: number }[];
      let songCount: { count: number }[];
      let royaltyStats: { totalStreams: string | null; totalRoyalties: string | null }[];

      // Apply period filters if both provided
      if (startPeriod && endPeriod) {
        const startNum = toComparable(startPeriod);
        const endNum = toComparable(endPeriod);
        
        // SQL expression to convert MM-YYYY to YYYYMM for proper date comparison
        // reports.reportPeriod format: "MM-YYYY" -> extract as CONCAT(year, month)
        const reportPeriodComparable = sql<string>`CONCAT(SUBSTRING(report_period, 4, 4), SUBSTRING(report_period, 1, 2))`;
        const songPeriodComparable = sql<string>`CONCAT(SUBSTRING(first_seen_period, 4, 4), SUBSTRING(first_seen_period, 1, 2))`;
        const royaltyPeriodComparable = sql<string>`CONCAT(SUBSTRING(period, 4, 4), SUBSTRING(period, 1, 2))`;
        
        // Filter artist_reports by period (via reports join)
        artistCount = await db
          .select({ count: countDistinct(artistReports.artistName) })
          .from(artistReports)
          .innerJoin(reports, eq(artistReports.reportId, reports.id))
          .where(
            sql`${reportPeriodComparable} >= ${startNum} AND ${reportPeriodComparable} <= ${endNum}`
          );

        // Filter songs by firstSeenPeriod
        songCount = await db
          .select({ count: count() })
          .from(songs)
          .where(
            sql`${songPeriodComparable} >= ${startNum} AND ${songPeriodComparable} <= ${endNum}`
          );

        // Filter royalties by period
        royaltyStats = await db
          .select({
            totalStreams: sum(royalties.quantity),
            totalRoyalties: sum(royalties.remuneration),
          })
          .from(royalties)
          .where(
            sql`${royaltyPeriodComparable} >= ${startNum} AND ${royaltyPeriodComparable} <= ${endNum}`
          );
      } else {
        // No filter - get all data
        artistCount = await db
          .select({ count: countDistinct(artistReports.artistName) })
          .from(artistReports);

        songCount = await db
          .select({ count: count() })
          .from(songs);

        royaltyStats = await db
          .select({
            totalStreams: sum(royalties.quantity),
            totalRoyalties: sum(royalties.remuneration),
          })
          .from(royalties);
      }

      return res.status(200).json({
        totalArtists: artistCount[0]?.count || 0,
        totalSongs: songCount[0]?.count || 0,
        totalStreams: Number(royaltyStats[0]?.totalStreams) || 0,
        totalRoyalties: Number(royaltyStats[0]?.totalRoyalties) || 0,
      });
    } catch (error) {
      console.error('Error fetching analytics overview:', error);
      return res.status(500).json({
        message: 'Помилка отримання загальної статистики',
      });
    }
  });

  /**
   * GET /api/analytics/artist-ltv
   * Розрахувати середній час життя артиста на платформі (LTV в місяцях)
   * Логіка: для кожного артиста знаходимо першу та останню пісню за датою релізу (firstSeenPeriod)
   * Query params: startPeriod (MM-YYYY), endPeriod (MM-YYYY) - optional period filter
   */
  app.get('/api/analytics/artist-ltv', async (req, res) => {
    try {
      const { startPeriod, endPeriod } = req.query as { startPeriod?: string; endPeriod?: string };
      
      // Helper to convert MM-YYYY to comparable format YYYYMM
      const toComparable = (period: string) => {
        const [month, year] = period.split('-');
        return `${year}${month}`;
      };

      // Helper to calculate months difference between two periods (MM-YYYY format)
      const monthsDiff = (first: string, last: string): number => {
        const [m1, y1] = first.split('-').map(Number);
        const [m2, y2] = last.split('-').map(Number);
        return (y2 - y1) * 12 + (m2 - m1) + 1; // +1 to include both months
      };

      // Get all songs with their artist and firstSeenPeriod
      let songData: { artist: string; firstSeenPeriod: string }[];

      if (startPeriod && endPeriod) {
        const startNum = toComparable(startPeriod);
        const endNum = toComparable(endPeriod);
        const songPeriodComparable = sql<string>`CONCAT(SUBSTRING(first_seen_period, 4, 4), SUBSTRING(first_seen_period, 1, 2))`;
        
        songData = await db
          .select({
            artist: songs.artist,
            firstSeenPeriod: songs.firstSeenPeriod,
          })
          .from(songs)
          .where(
            sql`${songPeriodComparable} >= ${startNum} AND ${songPeriodComparable} <= ${endNum}`
          );
      } else {
        songData = await db
          .select({
            artist: songs.artist,
            firstSeenPeriod: songs.firstSeenPeriod,
          })
          .from(songs);
      }

      // Group by artist and find first (min) and last (max) song release date
      const artistLifetimes = new Map<string, { first: string; last: string }>();
      
      for (const { artist, firstSeenPeriod } of songData) {
        const existing = artistLifetimes.get(artist);
        if (!existing) {
          artistLifetimes.set(artist, { first: firstSeenPeriod, last: firstSeenPeriod });
        } else {
          // Compare periods (convert to YYYYMM for comparison)
          const periodNum = toComparable(firstSeenPeriod);
          const firstNum = toComparable(existing.first);
          const lastNum = toComparable(existing.last);
          
          if (periodNum < firstNum) existing.first = firstSeenPeriod;
          if (periodNum > lastNum) existing.last = firstSeenPeriod;
        }
      }

      // Calculate average lifetime (from first song to last song)
      let totalMonths = 0;
      let artistCount = 0;
      
      artistLifetimes.forEach(({ first, last }) => {
        totalMonths += monthsDiff(first, last);
        artistCount++;
      });

      const averageLtv = artistCount > 0 ? totalMonths / artistCount : 0;

      return res.status(200).json({
        averageLtv: Math.round(averageLtv * 10) / 10, // Round to 1 decimal
        artistCount,
      });
    } catch (error) {
      console.error('Error fetching artist LTV:', error);
      return res.status(500).json({
        message: 'Помилка розрахунку LTV артистів',
      });
    }
  });

  /**
   * ROYALTY PERFORMANCE METRICS ENDPOINTS (Phase 2)
   */

  /**
   * GET /api/royalty-metrics/top-earners
   * Отримати топ артистів або треків за доходом або прослуховуваннями
   * Query params: year (required), type (artist|track, default: artist), limit (1-50, default: 10), sortBy (revenue|streams, default: revenue)
   */
  app.get('/api/royalty-metrics/top-earners', async (req, res) => {
    try {
      // Validate parameters
      const year = req.query.year as string;
      const type = (req.query.type as string) || 'artist';
      const sortBy = (req.query.sortBy as string) || 'revenue';
      const limitRaw = parseInt(req.query.limit as string) || 10;
      const limit = Math.min(Math.max(limitRaw, 1), 50); // Clamp to 1-50

      if (!year || !/^\d{4}$/.test(year)) {
        return res.status(400).json({
          message: 'Невірний параметр year. Очікується формат: YYYY (наприклад, 2024)',
        });
      }

      if (type !== 'artist' && type !== 'track') {
        return res.status(400).json({
          message: 'Невірний параметр type. Дозволені значення: artist або track',
        });
      }

      if (sortBy !== 'revenue' && sortBy !== 'streams') {
        return res.status(400).json({
          message: 'Невірний параметр sortBy. Дозволені значення: revenue або streams',
        });
      }

      let data: any[];
      let totalRevenue = 0;

      if (type === 'artist') {
        // Top artists by revenue or streams
        const orderByClause = sortBy === 'revenue' 
          ? desc(sum(royalties.remuneration))
          : desc(sum(royalties.quantity));

        const results = await db
          .select({
            artist: royalties.artist,
            totalRevenue: sum(royalties.remuneration).mapWith(Number),
            streamCount: sum(royalties.quantity).mapWith(Number),
            trackCount: countDistinct(royalties.title).mapWith(Number),
          })
          .from(royalties)
          .where(like(royalties.period, `%-${year}`))
          .groupBy(royalties.artist)
          .orderBy(orderByClause)
          .limit(limit);

        data = results.map(r => ({
          name: r.artist,
          revenue: r.totalRevenue || 0,
          streamCount: r.streamCount || 0,
          trackCount: r.trackCount || 0,
        }));

        totalRevenue = data.reduce((sum, item) => sum + item.revenue, 0);
      } else {
        // Top tracks by revenue or streams
        const orderByClause = sortBy === 'revenue' 
          ? desc(sum(royalties.remuneration))
          : desc(sum(royalties.quantity));

        const results = await db
          .select({
            artist: royalties.artist,
            title: royalties.title,
            totalRevenue: sum(royalties.remuneration).mapWith(Number),
            streamCount: sum(royalties.quantity).mapWith(Number),
          })
          .from(royalties)
          .where(like(royalties.period, `%-${year}`))
          .groupBy(royalties.artist, royalties.title)
          .orderBy(orderByClause)
          .limit(limit);

        data = results.map(r => ({
          name: `${r.artist} - ${r.title}`,
          revenue: r.totalRevenue || 0,
          streamCount: r.streamCount || 0,
        }));

        totalRevenue = data.reduce((sum, item) => sum + item.revenue, 0);
      }

      return res.status(200).json({
        data,
        meta: {
          filters: { year, type, limit, sortBy },
          totals: {
            totalRevenue,
            recordCount: data.length,
          },
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Error fetching top earners:', error);
      return res.status(500).json({
        message: 'Помилка отримання топ виконавців',
      });
    }
  });

  /**
   * GET /api/royalty-metrics/revenue-growth
   * Отримати динаміку доходів за рік (всі 12 місяців)
   * Query params: year (YYYY)
   */
  app.get('/api/royalty-metrics/revenue-growth', async (req, res) => {
    try {
      const year = req.query.year as string;

      if (!year || !/^\d{4}$/.test(year)) {
        return res.status(400).json({
          message: 'Параметр year обов\'язковий (формат: YYYY, наприклад 2024)',
        });
      }

      // Fetch royalties for the entire year
      const allRoyalties = await db
        .select({
          period: royalties.period,
          artist: royalties.artist,
          title: royalties.title,
          remuneration: royalties.remuneration,
        })
        .from(royalties)
        .where(like(royalties.period, `%-${year}`));

      // Aggregate by period
      const periodMap = new Map<string, { revenue: number; artists: Set<string>; tracks: Set<string> }>();
      
      for (const row of allRoyalties) {
        if (!periodMap.has(row.period)) {
          periodMap.set(row.period, {
            revenue: 0,
            artists: new Set(),
            tracks: new Set(),
          });
        }
        const periodData = periodMap.get(row.period)!;
        periodData.revenue += parseFloat(row.remuneration?.toString() || '0');
        periodData.artists.add(row.artist);
        periodData.tracks.add(`${row.artist}-${row.title}`);
      }

      // Generate all 12 months for the year (01-YYYY to 12-YYYY)
      const allMonths: Array<{
        period: string;
        revenue: number;
        artistCount: number;
        trackCount: number;
      }> = [];
      
      for (let month = 1; month <= 12; month++) {
        const monthStr = month.toString().padStart(2, '0');
        const period = `${monthStr}-${year}`;
        const periodData = periodMap.get(period);
        
        allMonths.push({
          period,
          revenue: periodData ? periodData.revenue : 0,
          artistCount: periodData ? periodData.artists.size : 0,
          trackCount: periodData ? periodData.tracks.size : 0,
        });
      }

      // Calculate growth percentages
      const data = allMonths.map((current, index) => {
        const prev = index > 0 ? allMonths[index - 1] : null;
        const currentRevenue = parseFloat(current.revenue.toString());
        const prevRevenue = prev ? parseFloat(prev.revenue.toString()) : 0;

        let growthPercent: number | null = null;
        if (prev && prevRevenue > 0) {
          growthPercent = ((currentRevenue - prevRevenue) / prevRevenue) * 100;
        }

        return {
          period: current.period,
          revenue: currentRevenue,
          artistCount: current.artistCount,
          trackCount: current.trackCount,
          growthPercent: growthPercent !== null ? parseFloat(growthPercent.toFixed(2)) : null,
        };
      });

      const totalRevenue = data.reduce((sum, item) => sum + item.revenue, 0);

      return res.status(200).json({
        data,
        meta: {
          filters: { year },
          totals: {
            totalRevenue,
            periodCount: data.length,
          },
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Error fetching revenue growth:', error);
      return res.status(500).json({
        message: 'Помилка отримання динаміки доходів',
      });
    }
  });

  /**
   * GET /api/royalty-metrics/service-distribution
   * Отримати розподіл доходів по streaming сервісах
   * Query params: year (required)
   */
  app.get('/api/royalty-metrics/service-distribution', async (req, res) => {
    try {
      const year = req.query.year as string;

      if (!year || !/^\d{4}$/.test(year)) {
        return res.status(400).json({
          message: 'Невірний параметр year. Очікується формат: YYYY (наприклад, 2024)',
        });
      }

      // Fetch all royalties for the year
      const allRoyalties = await db
        .select()
        .from(royalties)
        .where(like(royalties.period, `%-${year}`));

      // Aggregate by service in application
      const serviceMap = new Map<string, {
        revenue: number;
        streams: number;
        tracks: Map<string, number>;
      }>();

      for (const row of allRoyalties) {
        if (!serviceMap.has(row.service)) {
          serviceMap.set(row.service, {
            revenue: 0,
            streams: 0,
            tracks: new Map(),
          });
        }
        const serviceData = serviceMap.get(row.service)!;
        serviceData.revenue += parseFloat(row.remuneration?.toString() || '0');
        serviceData.streams += parseFloat(row.quantity?.toString() || '0');
        
        const trackKey = `${row.artist} - ${row.title}`;
        const currentTrackRevenue = serviceData.tracks.get(trackKey) || 0;
        serviceData.tracks.set(trackKey, currentTrackRevenue + parseFloat(row.remuneration?.toString() || '0'));
      }

      const totalRevenue = Array.from(serviceMap.values()).reduce((sum, s) => sum + s.revenue, 0);

      // Convert to sorted array with top track
      const data = Array.from(serviceMap.entries())
        .map(([service, serviceData]) => {
          // Find top track for this service
          let topTrack: string | null = null;
          let maxRevenue = 0;
          for (const [trackName, trackRevenue] of Array.from(serviceData.tracks.entries())) {
            if (trackRevenue > maxRevenue) {
              maxRevenue = trackRevenue;
              topTrack = trackName;
            }
          }

          return {
            service,
            revenue: serviceData.revenue,
            streamCount: Math.round(serviceData.streams),
            percentage: totalRevenue > 0 ? parseFloat(((serviceData.revenue / totalRevenue) * 100).toFixed(2)) : 0,
            topTrack: topTrack || '—',
          };
        })
        .sort((a, b) => b.revenue - a.revenue);

      return res.status(200).json({
        data,
        meta: {
          filters: { year },
          totals: {
            totalRevenue,
            serviceCount: data.length,
          },
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Error fetching service distribution:', error);
      return res.status(500).json({
        message: 'Помилка отримання розподілу по сервісах',
      });
    }
  });

  /**
   * GET /api/royalty-metrics/geo-analysis
   * Отримати географічний розподіл доходів
   * Query params: year (required), limit (1-50, default: 20)
   */
  app.get('/api/royalty-metrics/geo-analysis', async (req, res) => {
    try {
      const year = req.query.year as string;
      const limitRaw = parseInt(req.query.limit as string) || 20;
      const limit = Math.min(Math.max(limitRaw, 1), 50);

      if (!year || !/^\d{4}$/.test(year)) {
        return res.status(400).json({
          message: 'Невірний параметр year. Очікується формат: YYYY (наприклад, 2024)',
        });
      }

      // Fetch all royalties for the year
      const allRoyalties = await db
        .select()
        .from(royalties)
        .where(like(royalties.period, `%-${year}`));

      // Aggregate by country in application
      const countryMap = new Map<string, {
        revenue: number;
        artists: Map<string, number>;
        tracks: Map<string, number>;
      }>();

      for (const row of allRoyalties) {
        const country = row.country || 'Unknown';
        if (!countryMap.has(country)) {
          countryMap.set(country, {
            revenue: 0,
            artists: new Map(),
            tracks: new Map(),
          });
        }
        const countryData = countryMap.get(country)!;
        const rowRevenue = parseFloat(row.remuneration?.toString() || '0');
        countryData.revenue += rowRevenue;
        
        // Track artist revenue
        const currentArtistRevenue = countryData.artists.get(row.artist) || 0;
        countryData.artists.set(row.artist, currentArtistRevenue + rowRevenue);
        
        // Track track revenue
        const trackKey = `${row.artist} - ${row.title}`;
        const currentTrackRevenue = countryData.tracks.get(trackKey) || 0;
        countryData.tracks.set(trackKey, currentTrackRevenue + rowRevenue);
      }

      const totalRevenue = Array.from(countryMap.values()).reduce((sum, c) => sum + c.revenue, 0);

      // Convert to sorted array, find top artist/track per country, apply limit
      const data = Array.from(countryMap.entries())
        .map(([country, countryData]) => {
          // Find top artist
          let topArtist: string | null = null;
          let maxArtistRevenue = 0;
          for (const [artist, artistRevenue] of Array.from(countryData.artists.entries())) {
            if (artistRevenue > maxArtistRevenue) {
              maxArtistRevenue = artistRevenue;
              topArtist = artist;
            }
          }

          // Find top track
          let topTrack: string | null = null;
          let maxTrackRevenue = 0;
          for (const [trackName, trackRevenue] of Array.from(countryData.tracks.entries())) {
            if (trackRevenue > maxTrackRevenue) {
              maxTrackRevenue = trackRevenue;
              topTrack = trackName;
            }
          }

          return {
            country,
            revenue: countryData.revenue,
            percentage: totalRevenue > 0 ? parseFloat(((countryData.revenue / totalRevenue) * 100).toFixed(2)) : 0,
            topArtist: topArtist || '—',
            topTrack: topTrack || '—',
          };
        })
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, limit);

      return res.status(200).json({
        data,
        meta: {
          filters: { year, limit },
          totals: {
            totalRevenue,
            countryCount: data.length,
          },
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Error fetching geo analysis:', error);
      return res.status(500).json({
        message: 'Помилка отримання географічного аналізу',
      });
    }
  });

  /**
   * POST /api/migrate-songs
   * Міграція даних про пісні з існуючих звітів (Server-Sent Events)
   */
  app.post('/api/migrate-songs', async (req, res) => {
    // Налаштовуємо SSE
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    try {
      // Отримуємо всі успішні звіти з original_file_id
      const successfulReports = await db
        .select({
          id: reports.id,
          reportPeriod: reports.reportPeriod,
          originalFileId: reports.originalFileId,
          fileName: reports.fileName,
        })
        .from(reports)
        .where(isNotNull(reports.originalFileId))
        .orderBy(reports.id);

      if (successfulReports.length === 0) {
        res.write(`data: ${JSON.stringify({ 
          type: 'error', 
          message: 'Немає звітів для міграції' 
        })}\n\n`);
        res.end();
        return;
      }

      const totalReports = successfulReports.length;
      let processedCount = 0;
      let successCount = 0;
      let errorCount = 0;
      let totalSongsAdded = 0;

      res.write(`data: ${JSON.stringify({ 
        type: 'start', 
        totalReports,
        message: `Початок міграції ${totalReports} звітів...` 
      })}\n\n`);

      // Обробляємо звіти послідовно
      for (const report of successfulReports) {
        try {
          processedCount++;
          const progress = Math.round((processedCount / totalReports) * 100);
          
          res.write(`data: ${JSON.stringify({ 
            type: 'progress',
            reportId: report.id,
            current: processedCount,
            total: totalReports,
            progress,
            message: `Обробка звіту ${processedCount}/${totalReports}: ${report.fileName} (${report.reportPeriod})...`
          })}\n\n`);

          // Завантажуємо оригінальний файл з Google Drive
          const fileBuffer = await downloadFile(report.originalFileId!);
          
          // Парсимо XLSX файл
          const rows = await loadReportRows(fileBuffer);
          
          // Зберігаємо пісні (saveSongsFromRows логує кількість доданих пісень)
          const songCountBefore = await db.select().from(songs);
          await saveSongsFromRows(rows, report.reportPeriod!);
          const songCountAfter = await db.select().from(songs);
          const songsAdded = songCountAfter.length - songCountBefore.length;
          
          totalSongsAdded += songsAdded;
          successCount++;

          res.write(`data: ${JSON.stringify({ 
            type: 'report-success',
            reportId: report.id,
            fileName: report.fileName,
            period: report.reportPeriod,
            songsAdded,
            message: `✅ ${report.fileName}: додано ${songsAdded} нових пісень`
          })}\n\n`);

        } catch (error) {
          errorCount++;
          const errorMessage = error instanceof Error ? error.message : 'Невідома помилка';
          
          console.error(`Migration error for report ${report.id}:`, error);
          
          res.write(`data: ${JSON.stringify({ 
            type: 'report-error',
            reportId: report.id,
            fileName: report.fileName,
            period: report.reportPeriod,
            error: errorMessage,
            message: `❌ ${report.fileName}: помилка - ${errorMessage}`
          })}\n\n`);
          
          // Продовжуємо обробку наступних звітів
        }
      }

      // Фінальна статистика
      res.write(`data: ${JSON.stringify({ 
        type: 'complete',
        totalReports,
        successCount,
        errorCount,
        totalSongsAdded,
        message: `Міграція завершена: успішно ${successCount}/${totalReports}, додано ${totalSongsAdded} нових пісень`
      })}\n\n`);

      res.end();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Невідома помилка';
      console.error('Migration endpoint error:', error);
      
      res.write(`data: ${JSON.stringify({ 
        type: 'error',
        message: `Помилка міграції: ${errorMessage}`
      })}\n\n`);
      
      res.end();
    }
  });

  /**
   * GET /api/artist-insights/one-song-artists
   * Артисти з однією піснею за весь період
   */
  app.get('/api/artist-insights/one-song-artists', async (req, res) => {
    try {
      const allSongs = await db.select().from(songs);
      
      // Групуємо по артистах і рахуємо пісні
      const artistSongCount = new Map<string, { count: number; firstSeen: string }>();
      
      for (const song of allSongs) {
        const existing = artistSongCount.get(song.artist);
        if (!existing) {
          artistSongCount.set(song.artist, {
            count: 1,
            firstSeen: song.firstSeenPeriod,
          });
        } else {
          existing.count++;
        }
      }
      
      // Фільтруємо тільки з 1 піснею
      const oneSongArtists = Array.from(artistSongCount.entries())
        .filter(([_, data]) => data.count === 1)
        .map(([artist, data]) => ({
          artist,
          songCount: data.count,
          firstSeenPeriod: data.firstSeen,
        }))
        .sort((a, b) => a.artist.localeCompare(b.artist, 'uk'));
      
      return res.status(200).json(oneSongArtists);
    } catch (error) {
      console.error('Error fetching one-song artists:', error);
      return res.status(500).json({ message: 'Помилка отримання артистів з однією піснею' });
    }
  });

  /**
   * GET /api/artist-insights/inactive-artists
   * Артисти без нових релізів понад 12 місяців
   */
  app.get('/api/artist-insights/inactive-artists', async (req, res) => {
    try {
      const allSongs = await db.select().from(songs);
      const now = new Date();
      
      // Знаходимо останній реліз кожного артиста
      const artistLastRelease = new Map<string, { period: string; date: Date }>();
      
      for (const song of allSongs) {
        const [month, year] = song.firstSeenPeriod.split('-');
        const releaseDate = new Date(parseInt(year), parseInt(month) - 1);
        
        const existing = artistLastRelease.get(song.artist);
        if (!existing || releaseDate > existing.date) {
          artistLastRelease.set(song.artist, {
            period: song.firstSeenPeriod,
            date: releaseDate,
          });
        }
      }
      
      // Фільтруємо тих, хто не випускав >12 місяців
      const inactiveArtists = Array.from(artistLastRelease.entries())
        .filter(([_, data]) => {
          const monthsDiff = (now.getTime() - data.date.getTime()) / (1000 * 60 * 60 * 24 * 30);
          return monthsDiff > 12;
        })
        .map(([artist, data]) => ({
          artist,
          lastReleasePeriod: data.period,
          monthsSinceLastRelease: Math.floor((now.getTime() - data.date.getTime()) / (1000 * 60 * 60 * 24 * 30)),
        }))
        .sort((a, b) => b.monthsSinceLastRelease - a.monthsSinceLastRelease);
      
      return res.status(200).json(inactiveArtists);
    } catch (error) {
      console.error('Error fetching inactive artists:', error);
      return res.status(500).json({ message: 'Помилка отримання неактивних артистів' });
    }
  });

  /**
   * GET /api/artist-insights/lost-artists
   * Артисти без релізів понад 18 місяців (втрачені)
   */
  app.get('/api/artist-insights/lost-artists', async (req, res) => {
    try {
      const allSongs = await db.select().from(songs);
      const now = new Date();
      
      // Знаходимо останній реліз кожного артиста
      const artistLastRelease = new Map<string, { period: string; date: Date }>();
      
      for (const song of allSongs) {
        const [month, year] = song.firstSeenPeriod.split('-');
        const releaseDate = new Date(parseInt(year), parseInt(month) - 1);
        
        const existing = artistLastRelease.get(song.artist);
        if (!existing || releaseDate > existing.date) {
          artistLastRelease.set(song.artist, {
            period: song.firstSeenPeriod,
            date: releaseDate,
          });
        }
      }
      
      // Фільтруємо тих, хто не випускав >18 місяців
      const lostArtists = Array.from(artistLastRelease.entries())
        .filter(([_, data]) => {
          const monthsDiff = (now.getTime() - data.date.getTime()) / (1000 * 60 * 60 * 24 * 30);
          return monthsDiff > 18;
        })
        .map(([artist, data]) => ({
          artist,
          lastReleasePeriod: data.period,
          monthsSinceLastRelease: Math.floor((now.getTime() - data.date.getTime()) / (1000 * 60 * 60 * 24 * 30)),
        }))
        .sort((a, b) => b.monthsSinceLastRelease - a.monthsSinceLastRelease);
      
      return res.status(200).json(lostArtists);
    } catch (error) {
      console.error('Error fetching lost artists:', error);
      return res.status(500).json({ message: 'Помилка отримання втрачених артистів' });
    }
  });

  /**
   * GET /api/artist-insights/regular-artists?year=YYYY
   * Артисти які стабільно випускають 1-3 пісні на рік
   */
  app.get('/api/artist-insights/regular-artists', async (req, res) => {
    try {
      const year = req.query.year as string | undefined;
      if (!year || !/^\d{4}$/.test(year)) {
        return res.status(400).json({ message: 'Потрібен параметр year у форматі YYYY' });
      }
      
      const allSongs = await db.select().from(songs);
      
      // Фільтруємо пісні за роком і групуємо по артистах
      const artistSongsInYear = new Map<string, number>();
      
      for (const song of allSongs) {
        const [_, songYear] = song.firstSeenPeriod.split('-');
        if (songYear === year) {
          artistSongsInYear.set(song.artist, (artistSongsInYear.get(song.artist) || 0) + 1);
        }
      }
      
      // Фільтруємо тих, хто випустив 1-3 пісні
      const regularArtists = Array.from(artistSongsInYear.entries())
        .filter(([_, count]) => count >= 1 && count <= 3)
        .map(([artist, count]) => ({
          artist,
          songCount: count,
          year,
        }))
        .sort((a, b) => a.artist.localeCompare(b.artist, 'uk'));
      
      return res.status(200).json(regularArtists);
    } catch (error) {
      console.error('Error fetching regular artists:', error);
      return res.status(500).json({ message: 'Помилка отримання регулярних артистів' });
    }
  });

  /**
   * GET /api/artist-insights/single-release-year?year=YYYY
   * Артисти з однією піснею за обраний рік
   */
  app.get('/api/artist-insights/single-release-year', async (req, res) => {
    try {
      const year = req.query.year as string | undefined;
      if (!year || !/^\d{4}$/.test(year)) {
        return res.status(400).json({ message: 'Потрібен параметр year у форматі YYYY' });
      }
      
      const allSongs = await db.select().from(songs);
      
      // Фільтруємо пісні за роком і групуємо по артистах
      const artistSongsInYear = new Map<string, number>();
      
      for (const song of allSongs) {
        const [_, songYear] = song.firstSeenPeriod.split('-');
        if (songYear === year) {
          artistSongsInYear.set(song.artist, (artistSongsInYear.get(song.artist) || 0) + 1);
        }
      }
      
      // Фільтруємо тих, хто випустив рівно 1 пісню
      const singleReleaseArtists = Array.from(artistSongsInYear.entries())
        .filter(([_, count]) => count === 1)
        .map(([artist, count]) => ({
          artist,
          songCount: count,
          year,
        }))
        .sort((a, b) => a.artist.localeCompare(b.artist, 'uk'));
      
      return res.status(200).json(singleReleaseArtists);
    } catch (error) {
      console.error('Error fetching single-release artists:', error);
      return res.status(500).json({ message: 'Помилка отримання артистів з одним релізом' });
    }
  });

  /**
   * GET /api/artist-insights/returning-artists
   * Артисти які повернулися після перерви >6 місяців
   */
  app.get('/api/artist-insights/returning-artists', async (req, res) => {
    try {
      const allSongs = await db.select().from(songs).orderBy(songs.firstSeenPeriod);
      
      // Групуємо пісні по артистах
      const artistSongs = new Map<string, Array<{ period: string; date: Date }>>();
      
      for (const song of allSongs) {
        const [month, year] = song.firstSeenPeriod.split('-');
        const releaseDate = new Date(parseInt(year), parseInt(month) - 1);
        
        if (!artistSongs.has(song.artist)) {
          artistSongs.set(song.artist, []);
        }
        artistSongs.get(song.artist)!.push({ period: song.firstSeenPeriod, date: releaseDate });
      }
      
      // Знаходимо артистів з gap >6 місяців
      const returningArtists: Array<{
        artist: string;
        gapMonths: number;
        returnPeriod: string;
        previousPeriod: string;
      }> = [];
      
      for (const [artist, releases] of Array.from(artistSongs.entries())) {
        if (releases.length < 2) continue; // Потрібно мінімум 2 релізи
        
        // Сортуємо по даті
        releases.sort((a, b): number => a.date.getTime() - b.date.getTime());
        
        // Шукаємо найбільший gap
        let maxGap = 0;
        let maxGapIndex = -1;
        
        for (let i = 1; i < releases.length; i++) {
          const monthsDiff = (releases[i].date.getTime() - releases[i - 1].date.getTime()) / (1000 * 60 * 60 * 24 * 30);
          if (monthsDiff > maxGap) {
            maxGap = monthsDiff;
            maxGapIndex = i;
          }
        }
        
        if (maxGap > 6) {
          returningArtists.push({
            artist,
            gapMonths: Math.floor(maxGap),
            returnPeriod: releases[maxGapIndex].period,
            previousPeriod: releases[maxGapIndex - 1].period,
          });
        }
      }
      
      returningArtists.sort((a, b) => b.gapMonths - a.gapMonths);
      
      return res.status(200).json(returningArtists);
    } catch (error) {
      console.error('Error fetching returning artists:', error);
      return res.status(500).json({ message: 'Помилка отримання артистів що повернулися' });
    }
  });

  /**
   * GET /api/artist-insights/retained-artists
   * Артисти які випускають пісні 2+ роки підряд
   */
  app.get('/api/artist-insights/retained-artists', async (req, res) => {
    try {
      const allSongs = await db.select().from(songs);
      
      // Групуємо по артистах і знаходимо унікальні роки
      const artistYears = new Map<string, Set<string>>();
      
      for (const song of allSongs) {
        const [_, year] = song.firstSeenPeriod.split('-');
        
        if (!artistYears.has(song.artist)) {
          artistYears.set(song.artist, new Set<string>());
        }
        artistYears.get(song.artist)!.add(year);
      }
      
      // Знаходимо артистів з 2+ роками підряд
      const retainedArtists: Array<{
        artist: string;
        consecutiveYears: number;
        yearsActive: string[];
      }> = [];
      
      for (const [artist, yearsSet] of Array.from(artistYears.entries())) {
        const years = Array.from(yearsSet).map((y: string): number => parseInt(y)).sort((a, b): number => a - b);
        
        if (years.length < 2) continue;
        
        // Шукаємо найдовшу послідовність років підряд
        let maxConsecutive = 1;
        let currentConsecutive = 1;
        
        for (let i = 1; i < years.length; i++) {
          if (years[i] === years[i - 1] + 1) {
            currentConsecutive++;
            maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
          } else {
            currentConsecutive = 1;
          }
        }
        
        if (maxConsecutive >= 2) {
          retainedArtists.push({
            artist,
            consecutiveYears: maxConsecutive,
            yearsActive: years.map(y => y.toString()),
          });
        }
      }
      
      retainedArtists.sort((a, b) => b.consecutiveYears - a.consecutiveYears);
      
      return res.status(200).json(retainedArtists);
    } catch (error) {
      console.error('Error fetching retained artists:', error);
      return res.status(500).json({ message: 'Помилка отримання утриманих артистів' });
    }
  });

  /**
   * GET /api/artist-insights/all-artists
   * Повний перелік усіх унікальних артистів за весь час
   */
  app.get('/api/artist-insights/all-artists', async (req, res) => {
    try {
      const result = await db
        .selectDistinct({ artistName: artistReports.artistName })
        .from(artistReports)
        .orderBy(artistReports.artistName);

      const artists = result.map(r => r.artistName);

      return res.status(200).json({
        total: artists.length,
        artists,
      });
    } catch (error) {
      console.error('Error fetching all artists:', error);
      return res.status(500).json({ message: 'Помилка отримання списку артистів' });
    }
  });

  /**
   * GET /api/health
   * Перевірка стану сервера
   */
  app.get('/api/health', (req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  const httpServer = createServer(app);

  return httpServer;
}
