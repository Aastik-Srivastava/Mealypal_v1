/**
 * csvParser.ts
 *
 * Parse + generate the standard MealyPAL menu CSV template using PapaParse.
 *
 * Template columns (in order):
 *   day_of_week, meal_type, food_name, calories, protein, carbs, fats, serving_label
 *
 * Macros are optional — blank cells are left undefined and resolved later by
 * food matching. day_of_week / meal_type / food_name are required per row.
 */

import Papa from 'papaparse';

export type CSVRow = {
  day_of_week: string;
  meal_type: string;
  food_name: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
  serving_label?: string;
  rowNumber: number;
};

export type CSVParseResult = {
  validRows: CSVRow[];
  errors: Array<{ rowNumber: number; message: string }>;
};

const VALID_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

/** All template columns, in canonical order (used to generate the template). */
const TEMPLATE_COLUMNS = [
  'day_of_week',
  'meal_type',
  'food_name',
  'calories',
  'protein',
  'carbs',
  'fats',
  'serving_label',
] as const;

/** Columns that must be present for the file to be parseable at all. */
const REQUIRED_COLUMNS = ['day_of_week', 'meal_type', 'food_name'] as const;

/** Parse an optional numeric cell. Blank → undefined; invalid → records an error. */
function parseOptionalNumber(
  value: string | undefined,
  field: string,
  rowErrors: string[],
): number | undefined {
  const trimmed = (value ?? '').trim();
  if (trimmed === '') return undefined;

  const num = Number(trimmed);
  if (Number.isNaN(num)) {
    rowErrors.push(`${field} "${value}" is not a valid number`);
    return undefined;
  }
  if (num < 0) {
    rowErrors.push(`${field} must be 0 or greater`);
    return undefined;
  }
  return num;
}

export function parseMenuCSV(file: File): Promise<CSVParseResult> {
  return new Promise((resolve) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      // Tolerate casing / stray whitespace in the header row.
      transformHeader: (header) => header.trim().toLowerCase(),
      complete: (results) => {
        const errors: CSVParseResult['errors'] = [];
        const validRows: CSVRow[] = [];

        // 1. Header validation — bail immediately if essentials are missing.
        const headers = results.meta.fields ?? [];
        const missing = REQUIRED_COLUMNS.filter((col) => !headers.includes(col));
        if (missing.length > 0) {
          resolve({
            validRows: [],
            errors: [
              {
                rowNumber: 1,
                message: `Missing required column(s): ${missing.join(', ')}`,
              },
            ],
          });
          return;
        }

        // 2. Per-row validation. rowNumber counts the header as row 1.
        results.data.forEach((raw, index) => {
          const rowNumber = index + 2;
          const rowErrors: string[] = [];

          const day = (raw.day_of_week ?? '').trim().toLowerCase();
          const mealType = (raw.meal_type ?? '').trim();
          const foodName = (raw.food_name ?? '').trim();

          if (!day) {
            rowErrors.push('day_of_week is required');
          } else if (!VALID_DAYS.includes(day as (typeof VALID_DAYS)[number])) {
            rowErrors.push(
              `day_of_week "${raw.day_of_week}" must be one of: ${VALID_DAYS.join(', ')}`,
            );
          }
          if (!mealType) rowErrors.push('meal_type is required');
          if (!foodName) rowErrors.push('food_name is required');

          const calories = parseOptionalNumber(raw.calories, 'calories', rowErrors);
          const protein = parseOptionalNumber(raw.protein, 'protein', rowErrors);
          const carbs = parseOptionalNumber(raw.carbs, 'carbs', rowErrors);
          const fats = parseOptionalNumber(raw.fats, 'fats', rowErrors);

          const servingLabel = (raw.serving_label ?? '').trim();

          if (rowErrors.length > 0) {
            errors.push({ rowNumber, message: rowErrors.join('; ') });
            return;
          }

          validRows.push({
            day_of_week: day,
            meal_type: mealType,
            food_name: foodName,
            calories,
            protein,
            carbs,
            fats,
            serving_label: servingLabel || undefined,
            rowNumber,
          });
        });

        if (validRows.length === 0 && errors.length === 0) {
          errors.push({ rowNumber: 0, message: 'No data rows found in the CSV.' });
        }

        resolve({ validRows, errors });
      },
      error: (err) => {
        resolve({
          validRows: [],
          errors: [{ rowNumber: 0, message: `Failed to parse CSV: ${err.message}` }],
        });
      },
    });
  });
}

/** Build the template CSV: header row + a few vegetarian example rows. */
export function generateTemplateCSV(): string {
  return Papa.unparse({
    fields: [...TEMPLATE_COLUMNS],
    data: [
      ['monday', 'Breakfast', 'Poha', '180', '4', '35', '3', '1 plate'],
      ['monday', 'Lunch', 'Rajma Chawal', '450', '15', '68', '10', '1 bowl'],
      ['tuesday', 'Dinner', 'Paneer Butter Masala', '350', '14', '18', '24', '1 plate'],
    ],
  });
}

/** Generate the template and trigger a browser download. */
export function downloadTemplate(): void {
  const csv = generateTemplateCSV();
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = 'mealypal_menu_template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}