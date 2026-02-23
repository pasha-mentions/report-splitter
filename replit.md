# Muzika Distribution - Report Splitter

## Overview

This web application automates the splitting of monthly XLSX reports for muzika-distribution.com. It allows users to upload reports, automatically splits them into individual XLS files per artist, and uploads these to Google Drive with intelligent folder management. The system also tracks report history, provides an analytics dashboard for artist dynamics (churn, new artists, retained artists), and tracks new song appearances over time. The business vision is to streamline report distribution, reduce manual errors, and improve operational efficiency and artist satisfaction.

## User Preferences

I prefer clear, concise communication. When making changes, prioritize iterative development and ask for confirmation before implementing major architectural shifts. I like detailed explanations for complex solutions but expect routine tasks to be handled efficiently without excessive dialogue.

## System Architecture

The application employs a client-server architecture with distinct frontend and backend components.

**Frontend:**
*   **Technology:** React + TypeScript, Wouter for routing, TanStack React Query v5 for state management, Shadcn UI + Tailwind CSS for styling, Lucide React for icons, Vite for bundling.
*   **UI/UX:** Material Design 3 principles, Ukrainian localization, Inter and Roboto Mono typography, professional color palette, responsive design.
*   **Key Features:** Drag-and-drop file upload, manual period selection (month/year), visual progress tracking (4-step indicator), color-coded report status badges (success, failed, partial, processing), and dedicated pages for home, history, analytics, and artist insights.
*   **Data Flow:** Uses native `fetch` with Server-Sent Events (SSE) for real-time processing updates.

**Backend:**
*   **Technology:** Express.js + TypeScript.
*   **Core Logic:** Handles report splitting, Google Drive interactions, and PostgreSQL operations via Drizzle ORM.
*   **API Endpoints:**
    *   `POST /api/upload-report`: Uploads and processes XLSX, streams progress via SSE.
    *   `GET /api/reports`: Retrieves report history.
    *   `GET /api/reports/:id`: Fetches detailed report information.
    *   `POST /api/reports/:id/clear-files`: Clears Drive files for failed/partial reports.
    *   `DELETE /api/reports/:id`: Deletes report and all associated files.
    *   `POST /api/reports/:id/reprocess`: Reprocesses an existing report from its original file.
    *   `GET /api/analytics/overview`: Platform-wide statistics (total unique artists, total songs, total streams, total royalties in EUR) using database-level COUNT DISTINCT and SUM aggregations.
    *   `GET /api/analytics/artist-trends`: Artist count trends over time.
    *   `GET /api/analytics/artist-churn/:period`: Artist churn analysis (new, lost, retained).
    *   `GET /api/analytics/song-trends`: New song appearance trends.
    *   `GET /api/artist-insights/*`: Seven distinct endpoints for artist lifecycle analysis (one-hit, inactive, lost, regular, single-release, returning, retained artists).
*   **Report Processing:**
    *   Uses `xlsx` (SheetJS) with strict 14-column header validation (searching rows 1-10 if needed).
    *   Supports column name normalization via `COLUMN_ALIASES`.
    *   Handles multi-artist entries by duplicating rows.
    *   Generates artist-specific XLS files (`[artist name MM-YYYY].xls`) and uploads to Google Drive.
    *   Stores original XLSX files for reprocessing.
    *   Tracks unique songs using ISRC or Artist+Title, recording `firstSeenPeriod`.
*   **Report Lifecycle:** Manages reports through states: processing, success, partial, failed, allowing for file clearing, re-processing, and full deletion.

**Database:**
*   **Type:** PostgreSQL, managed with Drizzle ORM.
*   **Schema:**
    *   `reports`: Stores report metadata, status, and error messages.
    *   `artist_reports`: Details for each artist's split report (links, row count).
    *   `songs`: Stores unique songs with `firstSeenPeriod` for trend analysis.
    *   `royalties`: Stores transactional revenue data per report (artist, title, ISRC, service, country, quantity, pricePerUnit, remuneration, currency). Added in Phase 2 for Royalty Performance Metrics.

**Error Handling:** Includes validation for file size, format, required columns, specific handling for Google Drive API issues, and robust backend `try-catch` blocks with detailed logging.

**Platform Analytics:**
*   **Overview Statistics:** Display 5 key metrics at top of Analytics page in responsive 5-card grid: total unique artists, total songs, total stream count, total royalties (EUR), and Artist LTV (average lifetime in months). Uses efficient database-level COUNT DISTINCT and SUM aggregations. Supports period filtering via start/end month-year selectors with Ukrainian month names. LTV calculation: finds first/last song release date (songs.firstSeenPeriod) for each artist, calculates months difference (inclusive), returns average across all artists with songs.
*   **Artist Trends:** Track artist count dynamics over time with interactive charts.
*   **Song Trends:** Monitor new song appearances by period.
*   **Artist Churn:** Analyze new, lost, and retained artists between periods.

**Artist Insights (Phase 1):**
*   **Metrics:** Provides 7 key metrics: One-hit, Inactive, Lost, Regular, Single-release, Returning, and Retained Artists.
*   **Implementation:** Backend endpoints process `songs` table data; frontend provides a dedicated page with cards for each metric, year selectors, and detailed artist lists.

**Royalty Performance Metrics (Phase 2):**
*   **Status:** **✅ PRODUCTION READY** - Backend API endpoints and frontend RoyaltyMetricsPage fully implemented, tested, and verified with 393K royalty records.
*   **Database:** `royalties` table with numeric(18,6) monetary fields, composite indexes on (artist+period, service+period, reportId). Note: Supports negative values for chargebacks/corrections.
*   **Processing:** saveRoyaltiesFromRows() integrated into upload/reprocess flows - batch insert (500 chunks), transaction-wrapped, idempotent. Handles null country values with "Unknown" fallback.
*   **Backfill:** Completed for all historical reports (01-2023 to 08-2025), yielding 487,466 royalty records. Script available at `scripts/backfill-royalties.ts`.
*   **Currency:** All royalty data stored in EUR. Frontend displays amounts with € symbol using EUR currency formatter.
*   **API Endpoints (field names unified for frontend compatibility):**
    *   `GET /api/royalty-metrics/top-earners?year=YYYY&type=artist|track&limit=N&sortBy=revenue|streams`: Returns `{ data: [{ name, revenue, streamCount, trackCount }] }`. Top artists/tracks sorted by revenue OR stream count (uses Drizzle aggregate helpers with dynamic ORDER BY).
    *   `GET /api/royalty-metrics/revenue-growth?year=YYYY`: Returns `{ data: [{ period, revenue, growthPercent }] }`. Revenue growth for all 12 months of specified year with consecutive % change.
    *   `GET /api/royalty-metrics/service-distribution?year=YYYY`: Returns `{ data: [{ service, revenue, percentage, topTrack (string) }] }`. Service breakdown with top track per service.
    *   `GET /api/royalty-metrics/geo-analysis?year=YYYY&limit=N`: Returns `{ data: [{ country, revenue, percentage, topArtist (string), topTrack (string) }] }`. Geographic distribution with leaders per country.
*   **Frontend (RoyaltyMetricsPage):**
    *   **Path:** `/royalty-metrics` with navigation button "Роялті" on HomePage.
    *   **Charts:** 4 recharts visualizations - Top Earners (BarChart - adaptive based on sortBy), Revenue Growth (LineChart with dual lines), Service Distribution (PieChart), Geographic Analysis (horizontal BarChart).
    *   **Filters:** Year selector (default: 2024), earner type toggle (artist/track), **sortBy selector (revenue/streams - NEW)**, growth period range (01-2024 to 12-2024).
    *   **Top Earners Modes:**
        *   **Revenue mode (default):** Sorts by revenue, shows € as primary metric, DollarSign icon, chart displays revenue bars.
        *   **Streams mode:** Sorts by stream count, shows play count as primary metric, Music2 icon, chart displays stream count bars.
    *   **Features:** EUR currency formatting throughout, Ukrainian localization, dark theme, loading states with Skeleton, empty state messages for years without data, null-safe tooltip formatters, responsive grid layouts, copy-to-clipboard for all artist lists.
    *   **Data Display:** Artist/track cards show primary metric (revenue or streams) based on selected mode with secondary metric as supporting info. Top tracks/artists per service/country (handles missing data with "—" placeholder).
    *   **Testing:** Playwright e2e tests verify navigation, filters, EUR currency display, chart rendering with real data, sortBy mode switching, and backward compatibility with Phase 1 pages.

## Maintenance Scripts

**Backfill Royalties (One-time setup for Phase 2):**

If you have existing reports in the database that were created before the `royalties` table was added, run this script to populate royalty data for them:

```bash
tsx scripts/backfill-royalties.ts
```

**What it does:**
- Finds all reports without royalty records (LEFT JOIN filter)
- Downloads original XLSX files from Google Drive
- Reprocesses each report to extract and save royalties
- Logs progress and provides summary (success/failed counts)
- Safe to re-run (idempotent - skips reports already having royalties)

**Prerequisites:**
- DATABASE_URL environment variable configured
- Google Drive API credentials available
- Original XLSX files stored in Google Drive (reports.originalFileId)

**Expected runtime:** ~5-10 seconds per report. For 71 reports: approximately 6-12 minutes.

**Output:**
- Per-report progress: [N/M] Processing report #ID...
- Success/failure confirmation per report
- Final summary with total counts
- Exit code 0 (success) or 1 (failures occurred)

**After completion:**
- Verify a sample report has royalty records in database
- Check report statuses remain correct (no unintended status changes)
- Script can be re-run safely to handle any failed reports

## External Dependencies

*   **Google Drive API:** Used for file storage and management, integrated via `googleapis` client library and Replit's Google Drive Blueprint connector.
*   **PostgreSQL Database:** Replit's built-in PostgreSQL for all application data.
*   **XLSX (SheetJS):** For parsing and generating Excel files.
*   **Multer:** For handling multipart/form-data file uploads.