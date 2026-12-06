/**
 * How far a property's inspection has got, for the property list, My
 * Inspections, Inspection Status and the property page's own ribbon: one
 * rule, so they all agree.
 *
 * A property's work is one Outside and one Inside pass per building, plus
 * one pass per unit it is to inspect. Each pass counts for as much of it as
 * is answered.
 *
 * Two things this puts right. The lists used to count the units from
 * buildingDetails[].unitsForInspection alone, which both the website and the
 * app save as 0 when a property is created, so a property read as 100% once
 * its Outside and Inside were done, units or no units. And a pass counted
 * in full as soon as it had a record, so a ribbon showed a section done
 * after its first answer.
 *
 * The app's src/utils/inspectionProgressUtils.ts keeps the same rule.
 */
import { sampleSize } from './reportRules';
import { INSIDE_ITEMS, OUTSIDE_ITEMS, UNIT_ITEMS } from './inspectionData';

type Loose = Record<string, any>;
type Section = 'outside' | 'inside' | 'unit';

/** How many items each section has to answer. */
const SECTION_ITEMS: Record<Section, number> = {
  outside: OUTSIDE_ITEMS.length,
  inside: INSIDE_ITEMS.length,
  unit: UNIT_ITEMS.length,
};

/**
 * The units the property is to inspect: the allocation saved on its
 * buildings when there is one, else the sample chosen for it, else the
 * sample the table gives its units.
 */
export function allocatedUnits(property: Loose | null | undefined): number {
  const details: Loose[] = Array.isArray(property?.buildingDetails) ? property.buildingDetails : [];
  const allocated = details.reduce((sum, detail) => sum + (Number(detail?.unitsForInspection) || 0), 0);
  if (allocated > 0) return allocated;
  const chosen = Number(property?.calculatedUnits);
  if (Number.isFinite(chosen) && chosen > 0) return chosen;
  return sampleSize(Number(property?.units) || 0);
}

/**
 * How much of a pass is done: the items answered over the section's items.
 * A record that keeps no answers counts as done, as every record used to.
 */
export function recordCompletion(record: Loose | null | undefined, section: Section): number {
  const responses = record?.responses ?? record?.inspectionData?.responses;
  if (!responses || typeof responses !== 'object') return 1;
  const values = Object.values(responses as Loose);
  if (values.length === 0) return 1;
  const answered = values.filter((value) => value !== null && value !== undefined && value !== '').length;
  const total = Math.max(values.length, SECTION_ITEMS[section] || 0);
  return Math.min(1, answered / total);
}

/** The pass a progress record is of, and its section; null for a record that is not a pass (a report draft). */
function passOf(record: Loose): { key: string; section: Section } | null {
  const type = String(record?.inspectionType || '').toLowerCase();
  const buildingId = record?.buildingId || 'B1';
  if (type.startsWith('unit_')) return { key: `${buildingId}_unit_${record?.unitId}`, section: 'unit' };
  if (type === 'inside' || type === 'outside') return { key: `${buildingId}_${type}`, section: type };
  return null;
}

/**
 * What a property's inspection has got to: the passes done in full, the
 * passes there are, and the percentage of the work answered.
 */
export function propertyProgress(
  property: Loose | null | undefined,
  progressRecords: Loose[] | null | undefined,
): { done: number; total: number; percent: number } {
  const propId = String(property?._id || property?.id || '');
  const own = (progressRecords || []).filter(
    (record) => String(record?.propertyId?._id ?? record?.propertyId ?? '') === propId,
  );

  // Each pass once, for the most of it any of its records has done.
  const passes = new Map<string, number>();
  for (const record of own) {
    const pass = passOf(record);
    if (!pass) continue;
    passes.set(pass.key, Math.max(passes.get(pass.key) || 0, recordCompletion(record, pass.section)));
  }

  const total = (Math.floor(Number(property?.buildings)) || 0) * 2 + allocatedUnits(property);
  let answered = 0;
  let done = 0;
  passes.forEach((completion) => {
    answered += completion;
    if (completion >= 1) done += 1;
  });
  const percent = total <= 0 ? 0 : Math.min(100, Math.round((answered / total) * 100));
  return { done: Math.min(done, total), total, percent };
}

/** Percentage of the property's inspection that is done, 0 to 100. */
export function propertyProgressPercent(property: Loose | null | undefined, progressRecords: Loose[] | null | undefined): number {
  return propertyProgress(property, progressRecords).percent;
}
