# Royalty Metrics Endpoints - Fixed Implementation Plan

## Helper Functions

### parseReportPeriod(period: string)
```typescript
// Parse "MM-YYYY" → { month, year } or null
const match = period.match(/^(\d{2})-(\d{4})$/);
return { month: parseInt(match[1]), year: parseInt(match[2]) };
```

### periodToNumeric(period: string)
```typescript
// Convert "MM-YYYY" to sortable numeric: year * 100 + month
// "01-2024" → 202401, "12-2024" → 202412
const { month, year } = parseReportPeriod(period);
return year * 100 + month;
```

### extractYear(period: string)
```typescript
// Returns year from "MM-YYYY" (substring 4,4)
return period.substring(3, 7); // "01-2024" → "2024"
```

### SQL Helper: Period to Numeric
```sql
-- Convert reportPeriod column to numeric for comparisons
(CAST(substring(reportPeriod, 4, 4) AS INTEGER) * 100 + 
 CAST(substring(reportPeriod, 1, 2) AS INTEGER))
```

## Endpoint 1: Top Earners

**GET /api/royalty-metrics/top-earners?year=2024&type=artist&limit=10**

**Fixed Track Grouping:**
```sql
-- For type=track: GROUP BY artist, title (unique identity)
SELECT 
  artist || ' - ' || title as trackName,
  artist,
  title,
  SUM(COALESCE(remuneration, 0)) as totalRevenue,
  SUM(COALESCE(quantity, 0)) as streamCount  -- Fixed: SUM quantity not COUNT
FROM royalties
WHERE substring(reportPeriod from 4 for 4) = '2024'
  AND currency = 'UAH'  -- Currency filter
GROUP BY artist, title
ORDER BY totalRevenue DESC
LIMIT 10;

-- For type=artist: GROUP BY artist
SELECT 
  artist,
  SUM(COALESCE(remuneration, 0)) as totalRevenue,
  SUM(COALESCE(quantity, 0)) as streamCount,  -- Fixed: SUM quantity
  COUNT(DISTINCT title) as trackCount
FROM royalties
WHERE substring(reportPeriod from 4 for 4) = '2024'
  AND currency = 'UAH'
GROUP BY artist
ORDER BY totalRevenue DESC
LIMIT 10;
```

**Validation:**
- year: 4-digit number
- type: 'artist' OR 'track' (enum)
- limit: 1-50 (default 10)

## Endpoint 2: Revenue Growth

**GET /api/royalty-metrics/revenue-growth?startPeriod=01-2024&endPeriod=12-2024**

**Period Validation:**
```typescript
const start = parseReportPeriod(startPeriod);
const end = parseReportPeriod(endPeriod);
const startNumeric = periodToNumeric(startPeriod);
const endNumeric = periodToNumeric(endPeriod);

// Check start ≤ end using numeric comparison
if (startNumeric > endNumeric) {
  return 400; // Invalid range
}
```

**Fixed Growth Calculation:**
```sql
WITH period_totals AS (
  SELECT 
    reportPeriod,
    SUM(COALESCE(remuneration, 0)) as totalRevenue,
    COUNT(DISTINCT artist) as artistCount,
    COUNT(DISTINCT (artist || '-' || title)) as trackCount
  FROM royalties
  WHERE (CAST(substring(reportPeriod, 4, 4) AS INTEGER) * 100 + 
         CAST(substring(reportPeriod, 1, 2) AS INTEGER))
        BETWEEN startNumeric AND endNumeric
    AND currency = 'UAH'
  GROUP BY reportPeriod
  ORDER BY reportPeriod
),
growth_calc AS (
  SELECT 
    reportPeriod,
    totalRevenue,
    artistCount,
    trackCount,
    LAG(totalRevenue) OVER (ORDER BY reportPeriod) as prevRevenue
  FROM period_totals
)
SELECT 
  reportPeriod,
  totalRevenue,
  artistCount,
  trackCount,
  CASE 
    WHEN prevRevenue IS NULL OR prevRevenue = 0 THEN NULL
    ELSE ((totalRevenue - prevRevenue) / prevRevenue) * 100
  END as growthPercent
FROM growth_calc;
```

**Zero-division guard:** Return NULL when prevRevenue = 0

## Endpoint 3: Service Distribution

**GET /api/royalty-metrics/service-distribution?year=2024**

**Fixed Correlated Subquery for Top Track (Aggregated):**
```sql
SELECT 
  r1.service,
  SUM(COALESCE(r1.remuneration, 0)) as totalRevenue,
  SUM(COALESCE(r1.quantity, 0)) as streamCount,  -- Fixed: SUM quantity
  (
    -- Fixed: Aggregate per track, then order
    SELECT sub.trackName FROM (
      SELECT (artist || ' - ' || title) as trackName, SUM(remuneration) as total
      FROM royalties r2
      WHERE r2.service = r1.service
        AND substring(r2.reportPeriod from 4 for 4) = '2024'
        AND r2.currency = 'UAH'
      GROUP BY artist, title
      ORDER BY total DESC
      LIMIT 1
    ) sub
  ) as topTrack
FROM royalties r1
WHERE substring(r1.reportPeriod from 4 for 4) = '2024'
  AND r1.currency = 'UAH'
GROUP BY r1.service
ORDER BY totalRevenue DESC;

-- Calculate percentage in application code after fetching total
```

## Endpoint 4: Geographic Analysis

**GET /api/royalty-metrics/geo-analysis?year=2024&limit=20**

**Fixed Correlated Subqueries (Aggregated):**
```sql
SELECT 
  r1.country,
  SUM(COALESCE(r1.remuneration, 0)) as totalRevenue,
  (
    -- Fixed: Aggregate per artist, then order
    SELECT sub.artist FROM (
      SELECT artist, SUM(remuneration) as total
      FROM royalties r2
      WHERE r2.country = r1.country
        AND substring(r2.reportPeriod from 4 for 4) = '2024'
        AND r2.currency = 'UAH'
      GROUP BY artist
      ORDER BY total DESC
      LIMIT 1
    ) sub
  ) as topArtist,
  (
    -- Fixed: Aggregate per track, then order
    SELECT sub.trackName FROM (
      SELECT (artist || ' - ' || title) as trackName, SUM(remuneration) as total
      FROM royalties r2
      WHERE r2.country = r1.country
        AND substring(r2.reportPeriod from 4 for 4) = '2024'
        AND r2.currency = 'UAH'
      GROUP BY artist, title
      ORDER BY total DESC
      LIMIT 1
    ) sub
  ) as topTrack
FROM royalties r1
WHERE substring(r1.reportPeriod from 4 for 4) = '2024'
  AND r1.currency = 'UAH'
GROUP BY r1.country
ORDER BY totalRevenue DESC
LIMIT 20;
```

## Currency Handling

**Approach:** Filter by currency='UAH' in all queries
- Assumption: All data in UAH (Ukrainian system)
- Future: Add currency parameter for multi-currency support

## Response Format (All Endpoints)

```typescript
{
  data: [...],
  meta: {
    filters: { year: "2024", type: "artist", limit: 10 },
    totals: { 
      totalRevenue: 123456.78, 
      recordCount: 1000 
    },
    pagination?: { offset: 0, limit: 10, total: 100 },
    generatedAt: "2025-11-10T12:00:00.000Z"
  }
}
```

## Edge Cases

1. **Empty results:** Return `{ data: [], meta: { totals: { totalRevenue: 0 } } }`
2. **NULL remuneration:** Use COALESCE(remuneration, 0)
3. **Missing periods in range:** Fill gaps with 0 revenue (optional)
4. **Zero division:** Return NULL for growth%
5. **Invalid periods:** Return 400 with validation error

## Performance

- Use substring() for year extraction (index-friendly)
- Existing indexes: (artist, reportPeriod), (service, reportPeriod)
- Consider: Expression index on substring(reportPeriod, 4, 4) if slow
- Expected: <500ms on 100K records
