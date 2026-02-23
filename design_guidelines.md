# Design Guidelines: Music Distribution Report Splitter

## Design Approach

**System Selected**: Material Design 3
**Rationale**: Utility-focused productivity application requiring clear data hierarchy, strong visual feedback for file operations, and excellent progress indication patterns.

## Core Design Principles

1. **Clarity Over Decoration**: Functional interface prioritizing task completion
2. **Progressive Disclosure**: Show information as needed during workflow steps
3. **Strong Feedback**: Clear visual confirmation for all file operations and processing states
4. **Scannable Data**: Easy-to-read tables and lists with good contrast

## Typography

**Font Family**: 
- Primary: 'Inter' or 'Roboto' from Google Fonts
- Monospace: 'Roboto Mono' for file names and data

**Hierarchy**:
- Page Title: text-3xl font-bold (32px)
- Section Headers: text-xl font-semibold (20px)
- Body Text: text-base font-normal (16px)
- Labels: text-sm font-medium (14px)
- Metadata/Captions: text-sm font-normal (14px)

## Layout System

**Container**: max-w-5xl mx-auto px-8 py-12
**Spacing Scale**: Use Tailwind units of 2, 4, 6, 8, 12, 16
- Component padding: p-6 or p-8
- Section spacing: mb-8 or mb-12
- Element gaps: gap-4 or gap-6
- Tight spacing: space-y-2
- Comfortable spacing: space-y-4

## Component Library

### 1. Upload Zone
- Large drag-and-drop area (min-h-64)
- Dashed border (border-2 border-dashed) with rounded corners (rounded-lg)
- Center-aligned icon and text
- Upload icon from Material Icons
- Accept state styling when dragging files over
- File type indicator: "XLSX файли до 10MB"

### 2. Progress Indicators
- Linear progress bar (h-2 rounded-full)
- Percentage display (text-lg font-semibold)
- Processing status text with animated dots
- Step-by-step breakdown:
  - Читання файлу
  - Розділення звітів
  - Створення папок
  - Завантаження файлів

### 3. Results Display
**Successful Uploads List**:
- Grid layout: grid grid-cols-1 gap-4
- Each item card: p-4 rounded-lg border
- Artist name (text-lg font-medium)
- File name (text-sm font-mono)
- Google Drive link with external link icon
- Success checkmark icon (Material Icons)

**Summary Card**:
- Prominent display at top after processing
- Total artists processed
- Total files created
- Processing time

### 4. Action Buttons
- Primary: bg-primary with adequate padding (px-6 py-3)
- Secondary: border variant
- Icon + Text combination
- Material Icons: upload, folder, check_circle, error

### 5. Status Messages
- Success: Green accent with check icon
- Error: Red accent with error icon
- Info: Blue accent with info icon
- Each message: p-4 rounded-lg with icon and text

## Page Structure

### Main Workflow
1. **Header Section** (py-8 border-b)
   - App title: "Розділення звітів"
   - Subtitle: "muzika-distribution.com"
   - Brief instruction text

2. **Upload Section** (py-12)
   - Upload zone (centered)
   - File requirements note
   - Upload button (if drag-drop not available)

3. **Processing Section** (conditional, py-8)
   - Progress bar
   - Current step indicator
   - Processing status

4. **Results Section** (conditional, py-8)
   - Summary card at top (mb-8)
   - Grid of processed artists
   - Action: "Завантажити новий звіт" button

## Interaction Patterns

**File Upload**:
- Click to browse or drag-and-drop
- Immediate file validation
- Clear error messages for wrong format

**Processing**:
- Smooth progress animation
- Real-time status updates
- Disable interactions during processing

**Results**:
- Clickable artist cards opening Google Drive in new tab
- External link icons clearly visible
- Hover states on interactive elements

## Visual Treatment

**Elevation**: Subtle shadows for cards (shadow-sm)
**Borders**: Consistent 1px borders (border) with neutral tones
**Corners**: Rounded (rounded-lg for large elements, rounded-md for small)
**Whitespace**: Generous padding and spacing for breathing room
**Focus States**: Clear outline-2 outline-offset-2 for keyboard navigation

## Accessibility

- All interactive elements keyboard accessible
- Clear focus indicators
- ARIA labels for icons
- Error messages associated with inputs
- Sufficient contrast ratios (WCAG AA minimum)
- Screen reader announcements for processing states

## Mobile Responsiveness

- Single column layout on mobile
- Touch-friendly tap targets (min 44x44px)
- Stack elements vertically (flex-col on mobile)
- Reduce padding: px-4 py-6 on mobile
- Full-width buttons on mobile

## Error Handling

- Invalid file format: Clear message with supported formats
- Upload failure: Retry option with error details
- Google Drive errors: Specific error messages with resolution steps
- Processing errors: Which artists failed and why