#!/usr/bin/env tsx

/**
 * Backfill Royalties Script
 * 
 * Автоматично заповнює royalties table для існуючих reports.
 * Знаходить всі reports без royalty records і reprocesses їх.
 * 
 * Usage:
 *   npm run backfill-royalties
 *   or
 *   tsx scripts/backfill-royalties.ts
 * 
 * Environment:
 *   Requires DATABASE_URL and Google Drive credentials
 */

import { db } from '../server/db';
import { reports, royalties } from '../shared/schema';
import { eq, isNull, sql } from 'drizzle-orm';
import { downloadFile } from '../server/lib/googleDrive';
import { processReport } from '../server/lib/reportProcessor';

interface BackfillResult {
  reportId: number;
  fileName: string;
  period: string;
  success: boolean;
  error?: string;
}

async function backfillRoyalties() {
  console.log('🚀 Starting royalties backfill process...\n');

  // Знаходимо всі reports без royalties
  const reportsToBackfill = await db
    .select({
      id: reports.id,
      fileName: reports.fileName,
      reportPeriod: reports.reportPeriod,
      originalFileId: reports.originalFileId,
      originalFileName: reports.originalFileName,
      status: reports.status,
    })
    .from(reports)
    .leftJoin(royalties, eq(reports.id, royalties.reportId))
    .where(
      sql`${reports.originalFileId} IS NOT NULL AND ${royalties.id} IS NULL`
    )
    .groupBy(reports.id);

  if (reportsToBackfill.length === 0) {
    console.log('✅ No reports need backfilling. All reports already have royalties!');
    process.exit(0);
  }

  console.log(`📊 Found ${reportsToBackfill.length} reports to backfill:\n`);
  reportsToBackfill.forEach((r, idx) => {
    console.log(`  ${idx + 1}. [${r.reportPeriod}] ${r.fileName} (status: ${r.status})`);
  });
  console.log('');

  const results: BackfillResult[] = [];
  let successCount = 0;
  let failureCount = 0;

  // Process кожен report sequentially
  for (let i = 0; i < reportsToBackfill.length; i++) {
    const report = reportsToBackfill[i];
    const progress = `[${i + 1}/${reportsToBackfill.length}]`;
    
    console.log(`${progress} Processing report #${report.id}: ${report.fileName}...`);

    try {
      // Завантажуємо original file з Google Drive
      if (!report.originalFileId) {
        throw new Error('Missing originalFileId');
      }

      console.log(`  📥 Downloading from Drive: ${report.originalFileName}...`);
      const fileBuffer = await downloadFile(report.originalFileId);
      console.log(`  ✓ Downloaded ${(fileBuffer.length / 1024).toFixed(1)} KB`);

      // Обробляємо звіт (saveOriginal=false - використовуємо існуючий)
      const reportPeriod = report.reportPeriod || 'Unknown';
      console.log(`  ⚙️  Processing report for period ${reportPeriod}...`);
      
      const processResult = await processReport(
        fileBuffer,
        reportPeriod,
        report.id,
        report.fileName || 'unknown.xlsx',
        false // saveOriginal=false
      );

      if (processResult.success) {
        successCount++;
        console.log(`  ✅ Success! Processed ${processResult.totalArtists} artists\n`);
        results.push({
          reportId: report.id,
          fileName: report.fileName || 'unknown',
          period: reportPeriod,
          success: true,
        });
      } else {
        failureCount++;
        const errorMsg = processResult.error || 'Unknown error';
        console.error(`  ❌ Failed: ${errorMsg}\n`);
        results.push({
          reportId: report.id,
          fileName: report.fileName || 'unknown',
          period: reportPeriod,
          success: false,
          error: errorMsg,
        });
      }

    } catch (error) {
      failureCount++;
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(`  ❌ Error: ${errorMessage}\n`);
      results.push({
        reportId: report.id,
        fileName: report.fileName || 'unknown',
        period: report.reportPeriod || 'Unknown',
        success: false,
        error: errorMessage,
      });
    }
  }

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('📈 BACKFILL SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total reports processed: ${reportsToBackfill.length}`);
  console.log(`✅ Successful: ${successCount}`);
  console.log(`❌ Failed: ${failureCount}`);
  console.log('='.repeat(60));

  if (failureCount > 0) {
    console.log('\n⚠️  Failed reports:');
    results.filter(r => !r.success).forEach(r => {
      console.log(`  - Report #${r.reportId} [${r.period}]: ${r.error}`);
    });
  }

  console.log('\n✨ Backfill process completed!');

  // Exit with appropriate code
  process.exit(failureCount > 0 ? 1 : 0);
}

// Run the backfill
backfillRoyalties().catch((error) => {
  console.error('💥 Fatal error during backfill:', error);
  process.exit(1);
});
