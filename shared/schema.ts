import { z } from "zod";
import { pgTable, serial, text, integer, timestamp, boolean, varchar, numeric, index, check } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";

// Схема для рядка звіту (як приходить з XLSX файлу)
export const reportRowSchema = z.object({
  "Партнер": z.string().optional(),
  "Partner": z.string().optional(),
  "Сервіс": z.string().optional(),
  "Service": z.string().optional(),
  "Альбом": z.string().optional(),
  "Album": z.string().optional(),
  "Тип": z.string().optional(),
  "Type": z.string().optional(),
  "Виконавець": z.string().optional(),
  "Artist": z.string().optional(),
  "Назва": z.string().optional(),
  "Name": z.string().optional(),
  "Кількість": z.union([z.string(), z.number()]).optional(),
  "Quantity": z.union([z.string(), z.number()]).optional(),
  "Ціна за одиницю": z.union([z.string(), z.number()]).optional(),
  "Price per unit": z.union([z.string(), z.number()]).optional(),
  "Винагорода нетто Ліцензіара": z.union([z.string(), z.number()]).optional(),
  "Net remuneration of Licensor": z.union([z.string(), z.number()]).optional(),
  "валюта": z.string().optional(),
  "Currency": z.string().optional(),
  "Звітний період": z.string().optional(),
  "Report period": z.string().optional(),
  "Країна": z.string().optional(),
  "Country": z.string().optional(),
});

export type ReportRow = z.infer<typeof reportRowSchema>;

// Схема для результату обробки одного артиста
export const artistReportResultSchema = z.object({
  artistName: z.string(),
  fileName: z.string(),
  rowCount: z.number(),
  googleDriveFolderId: z.string().optional(),
  googleDriveFileId: z.string().optional(),
  googleDriveLink: z.string().optional(),
  success: z.boolean(),
  error: z.string().optional(),
});

export type ArtistReportResult = z.infer<typeof artistReportResultSchema>;

// Схема для загального результату обробки
export const processResultSchema = z.object({
  success: z.boolean(),
  totalArtists: z.number(),
  processedArtists: z.number(),
  results: z.array(artistReportResultSchema),
  error: z.string().optional(),
  reportPeriod: z.string().optional(),
  originalFileId: z.string().optional(), // ID оригінального XLSX на Google Drive
  originalFileName: z.string().optional(), // Назва оригінального файлу
});

export type ProcessResult = z.infer<typeof processResultSchema>;

// Схема для відповіді сервера під час обробки
export const uploadResponseSchema = z.object({
  message: z.string(),
  processResult: processResultSchema.optional(),
});

export type UploadResponse = z.infer<typeof uploadResponseSchema>;

// ==================== DATABASE SCHEMA ====================

// Таблиця reports - зберігає історію завантажених звітів
export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  uploadDate: timestamp("upload_date").notNull().defaultNow(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  originalFileId: text("original_file_id"), // Google Drive ID оригінального XLSX файлу
  originalFileName: varchar("original_file_name", { length: 255 }), // Назва оригінального файлу
  totalArtists: integer("total_artists").notNull(),
  processedArtists: integer("processed_artists").notNull(),
  reportPeriod: varchar("report_period", { length: 50 }),
  status: varchar("status", { length: 50 }).notNull().default("success"),
  errorMessage: text("error_message"), // Повідомлення про помилку (для failed/partial статусів)
});

// Таблиця artist_reports - деталі по кожному артисту в звіті
export const artistReports = pgTable("artist_reports", {
  id: serial("id").primaryKey(),
  reportId: integer("report_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
  artistName: varchar("artist_name", { length: 255 }).notNull(),
  fileName: varchar("file_name", { length: 255 }).notNull(),
  rowCount: integer("row_count").notNull(),
  googleDriveFolderId: text("google_drive_folder_id"),
  googleDriveFileId: text("google_drive_file_id"),
  googleDriveLink: text("google_drive_link"),
  success: boolean("success").notNull().default(true),
  error: text("error"),
});

// Таблиця songs - зберігає інформацію про унікальні пісні
export const songs = pgTable("songs", {
  id: serial("id").primaryKey(),
  isrc: varchar("isrc", { length: 50 }), // International Standard Recording Code (може бути null)
  title: varchar("title", { length: 500 }).notNull(), // Назва пісні
  artist: varchar("artist", { length: 255 }).notNull(), // Виконавець
  album: varchar("album", { length: 500 }), // Альбом (опціонально)
  firstSeenPeriod: varchar("first_seen_period", { length: 50 }).notNull(), // MM-YYYY формат
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Таблиця royalties - зберігає транзакційні дані по роялті з кожного звіту
export const royalties = pgTable("royalties", {
  id: serial("id").primaryKey(),
  reportId: integer("report_id").notNull().references(() => reports.id, { onDelete: "cascade" }),
  artist: varchar("artist", { length: 255 }).notNull(), // Виконавець
  title: varchar("title", { length: 500 }).notNull(), // Назва пісні
  isrc: varchar("isrc", { length: 50 }), // ISRC код (може бути null)
  album: varchar("album", { length: 500 }), // Альбом
  service: varchar("service", { length: 255 }).notNull(), // Платформа (Spotify, Apple Music, etc.)
  country: varchar("country", { length: 100 }), // Країна
  period: varchar("period", { length: 50 }).notNull(), // Звітний період MM-YYYY
  quantity: numeric("quantity", { precision: 18, scale: 6 }).notNull().default("0"), // Кількість streams/sales (може бути дробова)
  pricePerUnit: numeric("price_per_unit", { precision: 18, scale: 6 }), // Ціна за одиницю (normalized)
  pricePerUnitRaw: text("price_per_unit_raw"), // Original value з XLSX
  remuneration: numeric("remuneration", { precision: 18, scale: 6 }).notNull(), // Винагорода (normalized для SUM/AVG)
  remunerationRaw: text("remuneration_raw"), // Original value з XLSX
  currency: varchar("currency", { length: 20 }).notNull(), // Валюта (збільшено для довгих назв)
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  // Indexes для швидких aggregations
  periodIdx: index("royalties_period_idx").on(table.period),
  artistPeriodIdx: index("royalties_artist_period_idx").on(table.artist, table.period),
  servicePeriodIdx: index("royalties_service_period_idx").on(table.service, table.period),
  reportIdIdx: index("royalties_report_id_idx").on(table.reportId),
}));

// Relations
export const reportsRelations = relations(reports, ({ many }) => ({
  artistReports: many(artistReports),
  royalties: many(royalties),
}));

export const artistReportsRelations = relations(artistReports, ({ one }) => ({
  report: one(reports, {
    fields: [artistReports.reportId],
    references: [reports.id],
  }),
}));

export const royaltiesRelations = relations(royalties, ({ one }) => ({
  report: one(reports, {
    fields: [royalties.reportId],
    references: [reports.id],
  }),
}));

// Drizzle types
export type Report = typeof reports.$inferSelect;
export type InsertReport = typeof reports.$inferInsert;
export type ArtistReport = typeof artistReports.$inferSelect;
export type InsertArtistReport = typeof artistReports.$inferInsert;
export type Song = typeof songs.$inferSelect;
export type InsertSong = typeof songs.$inferInsert;
export type Royalty = typeof royalties.$inferSelect;
export type InsertRoyalty = typeof royalties.$inferInsert;

// Zod schemas for validation
export const insertReportSchema = createInsertSchema(reports);
export const selectReportSchema = createSelectSchema(reports);
export const insertArtistReportSchema = createInsertSchema(artistReports);
export const selectArtistReportSchema = createSelectSchema(artistReports);
export const insertSongSchema = createInsertSchema(songs);
export const selectSongSchema = createSelectSchema(songs);
export const insertRoyaltySchema = createInsertSchema(royalties).omit({ id: true, createdAt: true });
export const selectRoyaltySchema = createSelectSchema(royalties);
