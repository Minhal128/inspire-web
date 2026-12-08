/**
 * Enhanced NSPIRE PDF Report Service for Web
 *
 * Draws the NSPIRE inspection report: the summary page's preview here and,
 * through the app's copy of this file, the app's report. What the report says
 * and how it is scored is in ./reportRules; this file only lays it out.
 *
 * Top to bottom: the logo and title; the inspection's details; the preliminary
 * and final scores; the building and unit counts; the deficiency summary; a
 * block for every building of the property with its outside, inside and unit
 * deficiencies; the general comments; the certificate; the footer.
 */

import {
  collectGeneralComments,
  generalCommentFindings,
  generalCommentHeading,
  withoutGeneralComments,
} from './generalComments';
import type { GeneralCommentEntry } from './generalComments';
import {
  CERTIFICATE_STATEMENT,
  CERTIFICATE_TITLE,
  COUNT_COLUMNS,
  DEFICIENCY_COLUMNS,
  FOOTER_LINES,
  INSPECTOR_NAME_LABEL,
  POSSIBLE_SCORE,
  REPORT_TITLE,
  SCORE_AREAS,
  formatPoints,
  findingPictures,
  inspectionTypeLabel,
  placeLabel,
  unitLabel,
  reportChecklistLines,
  unitChecklistLabel,
  reportBuilding,
  reportBuildings,
  reportScores,
  rowRules,
  scoreArea,
  scoreSeverity,
} from './reportRules';
import type { InspectionCounts, ReportScores, RowRules, ScoreArea, ScoreSeverity } from './reportRules';
import {
  type NSPIREInspectionReport,
  type DeficiencyEntry,
  type InspectionMetadata,
  type PDFGenerationOptions,
  DEFAULT_PDF_OPTIONS,
} from './nspireReport';

/** A deficiency as the report draws it: scored, and filed under a building. */
type ReportRow = DeficiencyEntry & RowRules & { filedUnder: string; unitLabel: string; place: string; scored: ScoreArea | null };

/** How wide each column of a deficiency table is, in the order of DEFICIENCY_COLUMNS. */
const DEFICIENCY_COLUMN_WIDTHS = ['12.5%', '15%', '8.8%', '17.9%', '4.9%', '9.1%', '7.9%', '6.7%', '8%', '9.2%'];

const SEVERITIES: ScoreSeverity[] = ['Life-Threatening', 'Severe', 'Moderate', 'Low'];

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** "Unit 2" before "Unit 10": text compared with its numbers read as numbers. */
function naturalCompare(a: string, b: string): number {
  const parts = (text: string): string[] => text.toLowerCase().match(/\d+|\D+/g) || [];
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const bothNumbers = /^\d/.test(left[index]) && /^\d/.test(right[index]);
    if (bothNumbers) {
      const difference = Number(left[index]) - Number(right[index]);
      if (difference !== 0) return difference;
    } else if (left[index] !== right[index]) {
      return left[index] < right[index] ? -1 : 1;
    }
  }
  return left.length - right.length;
}

/**
 * The stylesheet of the report
 */
function generateEnhancedStyles(options: PDFGenerationOptions): string {
  return `
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 8.5pt;
      line-height: 1.25;
      color: #000000;
      padding: 36px 60px;
      background: #FFFFFF;
    }

    /* Header */
    .report-header {
      text-align: center;
      margin-bottom: 20px;
    }

    .nspire-logo {
      width: 200px;
      height: auto;
      object-fit: contain;
      margin: 0 auto 6px;
      display: block;
    }

    .header-title {
      font-size: 15pt;
      font-weight: bold;
      color: #000000;
      text-align: center;
      margin-bottom: 16px;
      text-transform: uppercase;
      letter-spacing: normal;
      line-height: 1.1;
    }

    .header-metadata {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 20px;
      font-size: 8.5pt;
    }

    .header-left, .header-right {
      text-align: left;
    }

    .header-row {
      margin-bottom: 3px;
      display: flex;
    }

    .header-label {
      font-weight: bold;
      display: inline-block;
      width: 92pt;
      flex-shrink: 0;
    }

    .header-value {
      color: #000000;
      flex: 1;
    }

    /* Scores: two boxes side by side */
    .scores-section {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 13px;
      margin: 22px 0 12px;
    }

    .score-block {
      border: 1px solid #555;
      padding: 6px 10px;
      text-align: left;
    }

    .score-block h3 {
      font-size: 9.5pt;
      font-weight: bold;
      margin-bottom: 4px;
      text-decoration: underline;
    }

    .score-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 1px;
      font-size: 8.5pt;
    }

    .score-row.total {
      font-weight: normal;
      border-top: 0;
      margin-top: 0;
      padding-top: 0;
    }

    .score-label {
      flex: 1;
    }

    .score-value {
      font-weight: bold;
      min-width: 50px;
      text-align: right;
    }

    /* Tables */
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 12px;
      font-size: 8.5pt;
    }

    th {
      background: #FFFFFF;
      color: #000000;
      font-weight: bold;
      padding: 4px 4px;
      text-align: center;
      border: 1px solid #777;
    }

    td {
      padding: 4px;
      border: 1px solid #777;
      vertical-align: top;
      text-align: center;
    }

    td.left-align, th.left-align {
      text-align: left;
    }

    /* Section Titles */
    .section-title {
      font-size: 11pt;
      font-weight: bold;
      margin: 12px 0 9px;
      text-decoration: underline;
    }

    .inspection-data-section, .deficiency-summary-section {
      margin: 12px 0;
    }

    /* A building and its deficiencies */
    .building-section {
      margin: 12px 0 0;
    }

    .building-banner {
      font-size: 9.5pt;
      font-weight: bold;
      color: #006795;
      background: #E6F0F4;
      border: 1px solid #006795;
      padding: 2px 6px;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
      break-after: avoid;
      page-break-after: avoid;
    }

    .building-section .section-title {
      margin: 3px 0 9px;
      page-break-after: avoid;
    }

    .unit-title {
      font-size: 10pt;
      font-weight: bold;
      margin: 8px 0 0 0;
      page-break-after: avoid;
    }

    .inspected-unit-names {
      font-size: 9pt;
      color: #555555;
      margin: 0 0 8px;
      overflow-wrap: anywhere;
    }

    .no-deficiencies {
      font-size: 9pt;
      font-style: italic;
      color: #555555;
      margin: 4px 0 8px 0;
    }

    /* Deficiency table: ten columns */
    .deficiency-details-table {
      table-layout: fixed;
      font-size: 6.8pt;
      margin: 6px 0 10px;
      width: 95%;
    }

    .deficiency-details-table th {
      font-size: 6.8pt;
      padding: 4px 3px;
    }

    .deficiency-details-table td {
      font-size: 6.8pt;
      padding: 3px;
      overflow-wrap: anywhere;
      word-wrap: break-word;
    }

    .deficiency-image {
      width: 100%;
      max-width: none;
      height: 104pt;
      object-fit: contain;
      border: 0;
      display: block;
      margin: 0 auto;
    }

    .deficiency-photos.multiple {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 3px;
    }

    .deficiency-photos.multiple .deficiency-image {
      height: 44pt;
    }

    .deficiency-name {
      font-weight: bold;
      margin-bottom: 2px;
    }

    .nspire-code {
      font-size: 6.8pt;
      color: #000;
      font-style: normal;
      font-weight: bold;
    }

    .location-info {
      font-size: 6.8pt;
      line-height: 1.2;
      font-weight: bold;
    }

    /* General comments */
    .general-comments-box {
      border: 0;
      padding: 0;
    }

    .general-comment {
      margin-bottom: 3px;
      border: 1px solid #aaa;
      padding: 2px 7px;
    }

    .general-comment:last-child {
      margin-bottom: 0;
    }

    .general-comment-where {
      font-size: 8pt;
      font-weight: bold;
      text-transform: uppercase;
    }

    .general-comment-note {
      font-size: 8.5pt;
      line-height: 1.25;
      margin-top: 3px;
      white-space: pre-wrap;
      word-break: break-word;
      overflow-wrap: anywhere;
    }

    .general-comment-photos {
      margin-top: 10px;
    }

    .general-comment-photo {
      width: 49pt;
      height: 66pt;
      object-fit: contain;
      border: 0;
      display: inline-block;
      vertical-align: top;
      margin: 0 6px 6px 0;
    }

    /* Certificate */
    .certification-section {
      margin: 0;
      padding: 5px 7px 14px;
      border: 1px solid #aaa;
    }

    .certification-section .section-title {
      margin-top: 0;
    }

    .certificate-statement {
      margin-bottom: 12px;
      font-size: 8.5pt;
      line-height: 1.25;
    }

    .signature-area {
      display: flex;
      justify-content: flex-start;
      margin-top: 24px;
      gap: 60px;
    }

    .signature-name {
      font-size: 8.5pt;
      font-weight: bold;
      min-height: 12pt;
      margin-bottom: 5px;
    }

    .signature-line {
      border-bottom: 1px solid #999;
      width: 160pt;
      margin-bottom: 5px;
    }

    .signature-label {
      font-size: 7.5pt;
      color: #666666;
    }

    /* Footer */
    .report-footer {
      margin-top: 12px;
      text-align: left;
      font-size: 7.5pt;
      color: #666666;
      border-top: 0;
      padding-top: 0;
    }

    /* Page Break Control */
    .page-break {
      page-break-after: always;
    }

    .avoid-break {
      page-break-inside: avoid;
    }

    .general-comments-section .section-title {
      font-size: 8.5pt;
      text-decoration: none;
      margin: 0;
    }

    .deficiency-details-table thead {
      display: table-header-group;
    }

    @page {
      size: A4;
      margin: 12mm 16mm;
    }

    /* Print Specific */
    @media print {
      body {
        padding: 0;
      }

      .deficiency-summary-section {
        break-before: page;
      }

      .page-break {
        page-break-after: always;
      }
    }
  `;
}

/**
 * The logo, the title and the inspection's details
 */
function generateEnhancedHeader(metadata: InspectionMetadata, options: PDFGenerationOptions): string {
  let logoSrc = '/logo.png';
  if (typeof window !== 'undefined') {
    logoSrc = window.location.origin + '/logo.png';
  }

  return `
    <div class="report-header">
      <img src="${logoSrc}" class="nspire-logo" alt="NSPIRE Logo" />

      <h1 class="header-title">${REPORT_TITLE}</h1>

      <div class="header-metadata">
        <div class="header-left">
          <div class="header-row">
            <span class="header-label">Inspection No:</span>
            <span class="header-value">${escapeHtml(metadata.inspectionNo)}</span>
          </div>
          <div class="header-row">
            <span class="header-label">Inspection Type:</span>
            <span class="header-value">${escapeHtml(inspectionTypeLabel(metadata.inspectionType))}</span>
          </div>
          <div class="header-row">
            <span class="header-label">Escort Name:</span>
            <span class="header-value">${escapeHtml(metadata.inspectorName || '-')}</span>
          </div>
          <div class="header-row">
            <span class="header-label">${INSPECTOR_NAME_LABEL}:</span>
            <span class="header-value">${escapeHtml(metadata.inspectorName || '-')}</span>
          </div>
          <div class="header-row">
            <span class="header-label">Property Type:</span>
            <span class="header-value">Multifamily</span>
          </div>
        </div>

        <div class="header-right">
          <div class="header-row">
            <span class="header-label">Inspection Start Date:</span>
            <span class="header-value">${escapeHtml(metadata.startDate)}</span>
          </div>
          <div class="header-row">
            <span class="header-label">Inspection End Date:</span>
            <span class="header-value">${escapeHtml(metadata.endDate)}</span>
          </div>
          <div class="header-row">
            <span class="header-label">Report Created Date:</span>
            <span class="header-value">${escapeHtml(metadata.reportCreatedDate)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * The counts a report prints: what its builder counted or, for a report built
 * before it carried them, what its table of buildings and units says.
 */
function reportCounts(report: NSPIREInspectionReport): InspectionCounts {
  if (report.inspectionCounts) return report.inspectionCounts;
  const rowOf = (type: string) =>
    (report.inspectionData || []).find((row) => String(row.type).toLowerCase().startsWith(type));
  const building = rowOf('building');
  const unit = rowOf('unit');
  return {
    buildings: Number(building?.propertyTotal) || 0,
    units: Number(unit?.propertyTotal) || 0,
    sampleSize: Number(unit?.sampleSize) || 0,
    unitsInspected: Number(unit?.totalUnitsInspected) || 0,
  };
}

/**
 * The scores, the building and unit counts, and the deficiency summary
 */
function generateEnhancedSummaryPage(scores: ReportScores, counts: InspectionCounts, rows: ReportRow[]): string {
  const found = (area: ScoreArea, severity: ScoreSeverity): number =>
    rows.filter((row) => row.scored === area && scoreSeverity(row.severity) === severity).length;

  return `
    <div class="scores-section avoid-break">
      <div class="score-block">
        <h3>Preliminary Scores</h3>
        ${SCORE_AREAS.map(({ area, label }) => `
        <div class="score-row">
          <span class="score-label">${label}:</span>
          <span class="score-value">${POSSIBLE_SCORE[area]}</span>
        </div>`).join('')}
        <div class="score-row total">
          <span class="score-label">Preliminary Inspection Score:</span>
          <span class="score-value">${formatPoints(scores.preliminary)}</span>
        </div>
      </div>

      <div class="score-block">
        <h3>Final Scores</h3>
        <div class="score-row">
          <span class="score-label">Preliminary Inspection Score:</span>
          <span class="score-value">${formatPoints(scores.preliminary)}</span>
        </div>
        <div class="score-row">
          <span class="score-label">Calculated Score:</span>
          <span class="score-value">${formatPoints(scores.calculated)}</span>
        </div>
        <div class="score-row total">
          <span class="score-label">Final Score:</span>
          <span class="score-value">${formatPoints(scores.final)}</span>
        </div>
      </div>
    </div>

    <div class="inspection-data-section avoid-break">
      <h3 class="section-title">Building/Unit Inspection Data</h3>
      <table class="inspection-data-table">
        <thead>
          <tr>
            ${COUNT_COLUMNS.map((column) => `<th>${column}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${counts.buildings}</td>
            <td>${counts.units}</td>
            <td>${counts.unitsInspected}</td>
            <td>${counts.sampleSize}</td>
            <td>${counts.unitsInspected}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="deficiency-summary-section avoid-break">
      <h3 class="section-title">Deficiency Summary</h3>
      <table>
        <thead>
          <tr>
            <th class="left-align">Inspectable Area</th>
            ${SEVERITIES.map((severity) => `<th>${severity}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${SCORE_AREAS.map(({ area, label }) => `
          <tr>
            <td class="left-align">${label}</td>
            ${SEVERITIES.map((severity) => `<td>${found(area, severity)}</td>`).join('')}
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * One deficiency table: the ten columns of DEFICIENCY_COLUMNS
 */
function generateDeficiencyTable(rows: ReportRow[], options: PDFGenerationOptions): string {
  return `
        <table class="deficiency-details-table">
          <colgroup>
            ${DEFICIENCY_COLUMN_WIDTHS.map((width) => `<col style="width: ${width};" />`).join('')}
          </colgroup>
          <thead>
            <tr>
              ${DEFICIENCY_COLUMNS.map((column) => `<th>${column}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map((row) => {
              const photos = options.includeImages ? findingPictures(row) : [];
              return `
              <tr class="avoid-break">
                <td class="left-align">${escapeHtml(row.deficiencyDetails || 'No details provided')}</td>
                <td class="left-align">
                  <div class="deficiency-name">${escapeHtml(row.deficiencyName)}</div>
                  <div class="nspire-code">${escapeHtml(row.nspireCode)}</div>
                  <div class="location-info">${escapeHtml(row.filedUnder)} | ${escapeHtml(row.unitLabel || '-')}${row.place ? ` | ${escapeHtml(row.place)}` : ''}</div>
                </td>
                <td class="left-align">${escapeHtml(row.comments || '')}</td>
                <td><div class="deficiency-photos ${photos.length > 1 ? 'multiple' : ''}">${photos.map((photo, index) =>
                  `<img src="${escapeHtml(photo)}" alt="Deficiency picture ${index + 1}" class="deficiency-image" onerror="this.style.display='none';" />`
                ).join('')}</div></td>
                <td>${formatPoints(row.pts)}</td>
                <td>${escapeHtml(row.severity)}</td>
                <td>${escapeHtml(row.repairTime === '24 Hours' ? '24 hrs' : row.repairTime)}</td>
                <td>${formatPoints(row.ptsLost)}</td>
                <td>${row.possibleScore ?? '-'}</td>
                <td>${escapeHtml(row.recordedAt || '-')}</td>
              </tr>
            `; }).join('')}
          </tbody>
        </table>
  `;
}

/**
 * A building's block: its outside, inside and unit deficiencies, each said to
 * have none when it has none. The same block is drawn for every building.
 */
function generateBuildingSection(building: string, rows: ReportRow[], comments: GeneralCommentEntry[], checklist: { area: ScoreArea; label: string; status: string }[], options: PDFGenerationOptions): string {
  const areaBlock = (area: ScoreArea, title: string): string => {
    const found = rows.filter((row) => row.scored === area);
    const lines = reportChecklistLines(checklist.filter(row => row.area === area), found.map(row => row.unitLabel));
    const summary = lines.map(line => {
      if (line.kind === 'result') return '<div class="unit-title">' + escapeHtml(line.text) + '</div>';
      const style = line.kind === 'clear' ? 'no-deficiencies' : 'inspected-unit-names';
      return '<p class="' + style + '">' + escapeHtml(line.text) + '</p>';
    }).join('');
    if (!found.length) return `<h3 class="section-title">${title}</h3>${summary}`;
    if (area !== 'unit') {
      return `
        <h3 class="section-title">${title}</h3>
        ${summary}
        ${generateDeficiencyTable(found, options)}`;
    }

    // Unit deficiencies are listed unit by unit.
    const units = new Map<string, ReportRow[]>();
    found.forEach((row) => {
      const recorded = String(row.unit || '').trim();
      const unit = !recorded || recorded === '-' ? 'Unassigned' : recorded;
      units.set(unit, [...(units.get(unit) || []), row]);
    });
    return `
        <h3 class="section-title">${title}</h3>
        ${summary}
        ${[...units.keys()].sort(naturalCompare).map((unit) => {
          // The unit's heading is the name it was given, as given ("Apt 1A"), else
          // the unit as recorded: "Unit" before a bare number ("101"), a name
          // ("Flat 7", "Unit 001") as it is.
          const label = (units.get(unit) || [])[0]?.unitLabel || unit;
          return `
        <div class="unit-title">${escapeHtml(label !== unit ? label : /^\d/.test(unit) ? `Unit ${unit}` : unit)}</div>
        ${generateDeficiencyTable(units.get(unit) || [], options)}`;
        }).join('')}`;
  };

  // A deficiency that names none of the three areas is still shown.
  const elsewhere = rows.filter((row) => row.scored === null);

  return `
    <div class="building-section">
      <div class="building-banner">Building: ${escapeHtml(building)}</div>
      ${SCORE_AREAS.map(({ area, title }) =>
        areaBlock(area, title) + generateGeneralCommentsSection(comments.filter((entry) => scoreArea(entry.area) === area), options)
      ).join('')}
      ${elsewhere.length > 0 ? `
        <h3 class="section-title">Other Deficiencies</h3>
        ${generateDeficiencyTable(elsewhere, options)}` : ''}
      ${generateGeneralCommentsSection(comments.filter((entry) => scoreArea(entry.area) === null), options)}
    </div>
  `;
}

/**
 * Every building of the property, each with its block
 */
function generateEnhancedDeficiencyTable(buildings: string[], rows: ReportRow[], comments: GeneralCommentEntry[], checklist: { building: string; area: ScoreArea; label: string; status: string }[], options: PDFGenerationOptions): string {
  if (buildings.length === 0) {
    return `
      <div class="deficiency-details-section">
        <p style="text-align: center; padding: 20px; font-style: italic;">No inspection results recorded.</p>
      </div>
    `;
  }

  return buildings
    .map((building) =>
      generateBuildingSection(
        building,
        rows.filter((row) => row.filedUnder.toLowerCase() === building.toLowerCase()),
        comments.filter((entry) => entry.building.toLowerCase() === building.toLowerCase()),
        checklist.filter(row => row.building === building),
        options
      )
    )
    .join('');
}

/**
 * General comments: the inspector's notes and their pictures, per building,
 * unit and area. Each area displays its own notes and photos.
 */
function generateGeneralCommentsSection(entries: GeneralCommentEntry[], options: PDFGenerationOptions): string {
  if (entries.length === 0) return '';
  return `
    <div class="general-comments-section">
      <h3 class="section-title">General Comments</h3>
      <div class="general-comments-box">
        ${entries.map(entry => `
          <div class="general-comment avoid-break">
            <div class="general-comment-where">${escapeHtml(generalCommentHeading(entry))}</div>
            ${entry.note ? `<div class="general-comment-note">${escapeHtml(entry.note)}</div>` : ''}
            ${options.includeImages && entry.photos.length > 0 ? `
              <div class="general-comment-photos">
                ${entry.photos.map((photo, index) => `<img src="${escapeHtml(photo)}" alt="Comment photo ${index + 1}" class="general-comment-photo" onerror="this.style.display='none';" />`).join('')}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

/**
 * The certificate, signed by the inspector
 */
function generateEnhancedCertificationSection(certification: any, metadata: InspectionMetadata): string {
  const inspector = certification?.certifiedBy || metadata.inspectorName || '';
  return `
    <div class="certification-section avoid-break">
      <h3 class="section-title">${CERTIFICATE_TITLE}</h3>
      <p class="certificate-statement">${CERTIFICATE_STATEMENT}</p>

      <div class="signature-area">
        <div>
          <div class="signature-name">${escapeHtml(inspector)}</div>
          <div class="signature-line"></div>
          <div class="signature-label">${INSPECTOR_NAME_LABEL}</div>
        </div>
        <div>
          <div class="signature-name">${escapeHtml(certification?.certificationDate || '')}</div>
          <div class="signature-line" style="width: 100pt;"></div>
          <div class="signature-label">Date</div>
        </div>
      </div>
    </div>
  `;
}

/**
 * The footer
 */
function generateEnhancedFooter(options: PDFGenerationOptions): string {
  return `
    <div class="report-footer">
      ${FOOTER_LINES.map((line) => `<p>${line}</p>`).join('\n      ')}
    </div>
  `;
}

/**
 * Generate complete enhanced NSPIRE Report HTML
 */
export function generateEnhancedNSPIREReportHTML(
  report: NSPIREInspectionReport,
  options: PDFGenerationOptions = DEFAULT_PDF_OPTIONS
): string {
  // A general comment is a comment however it reached here: listed for the
  // report, or still sitting among the rows. Show it once under its area.
  const generalComments = collectGeneralComments([
    ...generalCommentFindings(report.generalCommentEntries),
    ...report.deficiencies,
  ]);

  // Every row is scored here, by the one set of rules, whoever built the
  // report: the scores above the tables are the sum of what the tables show.
  const counts = reportCounts(report);
  const names = report.buildingNames || [];
  const unitNames = report.unitNames || {};
  const rows: ReportRow[] = withoutGeneralComments(report.deficiencies).map((deficiency) => {
    const filedUnder = reportBuilding(deficiency.building, names);
    return {
      ...deficiency,
      ...rowRules(deficiency, counts.sampleSize),
      filedUnder,
      // The unit by the name it was given, and where in it the finding was.
      unitLabel: unitLabel(unitNames, filedUnder, deficiency.building, deficiency.unit),
      place: placeLabel(deficiency.room),
      scored: scoreArea(deficiency.area),
    };
  });
  const scores = reportScores(rows);
  const checklist = [
    ...(report.areaChecklist || []).map(result => ({
      building: reportBuilding(result.building, names), area: result.area, label: '', status: unitChecklistLabel(result),
    })),
    ...(report.unitChecklist || []).map(result => ({
      area: 'unit' as const,
      building: reportBuilding(result.building, names),
      label: unitLabel(unitNames, reportBuilding(result.building, names), result.building, result.unit),
      status: unitChecklistLabel(result),
    })),
  ].filter(row => row.status);
  const buildings = reportBuildings(names, [...rows, ...generalComments, ...checklist]);
  const filedComments = generalComments.map((entry) => ({
    ...entry, building: reportBuilding(entry.building, names),
    unit: unitLabel(unitNames, reportBuilding(entry.building, names), entry.building, entry.unit),
  }));

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${REPORT_TITLE}</title>
  <style>${generateEnhancedStyles(options)}</style>
</head>
<body>
  <div class="report-container">
    ${generateEnhancedHeader(report.metadata, options)}

    ${options.includeSummaryPage ? generateEnhancedSummaryPage(scores, counts, rows) : ''}

    ${options.includeDetailedDeficiencies
      ? generateEnhancedDeficiencyTable(buildings, rows, filedComments, checklist, options)
      : generateGeneralCommentsSection(filedComments, options)}

    <div class="avoid-break">
      ${options.includeCertification && report.certification ? generateEnhancedCertificationSection(report.certification, report.metadata) : ''}

      ${generateEnhancedFooter(options)}
    </div>
  </div>
</body>
</html>
  `;
}

/**
 * Export enhanced PDF using browser print dialog
 */
export function exportEnhancedPDF(report: NSPIREInspectionReport, options: PDFGenerationOptions = DEFAULT_PDF_OPTIONS): void {
  const html = generateEnhancedNSPIREReportHTML(report, options);

  // Open a new window with the enhanced report
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();

    // Wait for content to load, then trigger print
    printWindow.onload = () => {
      printWindow.print();
    };
  }
}

/**
 * Preview enhanced report in a new tab
 */
export function previewEnhancedReport(report: NSPIREInspectionReport, options: PDFGenerationOptions = DEFAULT_PDF_OPTIONS): void {
  const html = generateEnhancedNSPIREReportHTML(report, options);

  const previewWindow = window.open('', '_blank');
  if (previewWindow) {
    previewWindow.document.write(html);
    previewWindow.document.close();
  }
}

/**
 * Get enhanced report HTML string
 */
export function getEnhancedReportHTML(report: NSPIREInspectionReport, options: PDFGenerationOptions = DEFAULT_PDF_OPTIONS): string {
  return generateEnhancedNSPIREReportHTML(report, options);
}

export default {
  generateEnhancedNSPIREReportHTML,
  exportEnhancedPDF,
  previewEnhancedReport,
  getEnhancedReportHTML
};
