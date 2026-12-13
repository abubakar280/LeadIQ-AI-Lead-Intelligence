import type { CustomerRecord, EnquiryCategory } from './types';

export const REQUIRED_CSV_COLUMNS = [
  'customer_id',
  'customer_name',
  'email',
  'phone',
  'enquiry_category',
  'enquiry_date',
  'total_calls',
  'average_call_duration',
  'total_messages_sent',
  'total_messages_replied',
  'email_open_count',
  'email_click_count',
  'average_response_time_minutes',
  'follow_up_count',
  'successful_follow_ups',
  'website_visits',
  'product_interest_level',
  'last_interaction_date',
  'days_since_last_interaction',
  'engagement_score',
  'customer_activity_status',
  'conversion_status',
] as const;

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  result.push(cur.trim());
  return result;
}

export interface CsvParseResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  records: CustomerRecord[];
  missingColumnNames: string[];
  duplicateIdsInFile: number;
  invalidRowsCount: number;
}

export function parseAndValidateCustomerCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return {
      valid: false,
      errors: ['CSV file must contain a header row and at least one customer data row.'],
      warnings: [],
      records: [],
      missingColumnNames: [],
      duplicateIdsInFile: 0,
      invalidRowsCount: 0,
    };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const missingColumnNames = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));

  if (missingColumnNames.length > 0) {
    return {
      valid: false,
      errors: [`Missing required columns: ${missingColumnNames.join(', ')}`],
      warnings: [],
      records: [],
      missingColumnNames,
      duplicateIdsInFile: 0,
      invalidRowsCount: 0,
    };
  }

  const colIdx = new Map<string, number>();
  headers.forEach((h, i) => colIdx.set(h, i));

  const records: CustomerRecord[] = [];
  const seenIds = new Set<string>();
  let duplicateIdsInFile = 0;
  let invalidRowsCount = 0;
  const warnings: string[] = [];

  const parseNumOrNull = (val: string | undefined): number | null => {
    if (val === undefined || val === '' || val.toLowerCase() === 'null' || val.toLowerCase() === 'na') {
      return null;
    }
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  for (let r = 1; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r]);
    if (cells.length < headers.length - 2) {
      invalidRowsCount++;
      continue;
    }

    const get = (col: string) => cells[colIdx.get(col) ?? -1] ?? '';
    const cid = get('customer_id');
    if (!cid) {
      invalidRowsCount++;
      continue;
    }
    if (seenIds.has(cid)) {
      duplicateIdsInFile++;
    }
    seenIds.add(cid);

    const rawCat = get('enquiry_category') as EnquiryCategory;
    const validCats: EnquiryCategory[] = [
      'Product enquiry',
      'Service enquiry',
      'Pricing enquiry',
      'Consultation',
      'General enquiry',
    ];
    const cat: EnquiryCategory = validCats.includes(rawCat) ? rawCat : 'General enquiry';

    const convRaw = get('conversion_status');
    const conv = convRaw === '1' || convRaw.toLowerCase() === 'true' || convRaw.toLowerCase() === 'converted' ? 1 : 0;

    records.push({
      customer_id: cid,
      customer_name: get('customer_name') || `Customer ${cid}`,
      email: get('email') || `${cid.toLowerCase()}@imported.example`,
      phone: get('phone') || 'N/A',
      enquiry_category: cat,
      enquiry_date: get('enquiry_date') || '2026-11-01',
      total_calls: parseNumOrNull(get('total_calls')),
      average_call_duration: parseNumOrNull(get('average_call_duration')),
      total_messages_sent: parseNumOrNull(get('total_messages_sent')),
      total_messages_replied: parseNumOrNull(get('total_messages_replied')),
      email_open_count: parseNumOrNull(get('email_open_count')),
      email_click_count: parseNumOrNull(get('email_click_count')),
      average_response_time_minutes: parseNumOrNull(get('average_response_time_minutes')),
      follow_up_count: parseNumOrNull(get('follow_up_count')),
      successful_follow_ups: parseNumOrNull(get('successful_follow_ups')),
      website_visits: parseNumOrNull(get('website_visits')),
      product_interest_level: parseNumOrNull(get('product_interest_level')),
      last_interaction_date: get('last_interaction_date') || null,
      days_since_last_interaction: parseNumOrNull(get('days_since_last_interaction')),
      engagement_score: parseNumOrNull(get('engagement_score')),
      customer_activity_status: (get('customer_activity_status') as CustomerRecord['customer_activity_status']) || 'UNKNOWN',
      conversion_status: conv,
      is_synthetic: false,
    });
  }

  if (duplicateIdsInFile > 0) {
    warnings.push(`${duplicateIdsInFile} duplicate customer_id rows detected and will be deduplicated during cleaning.`);
  }
  if (invalidRowsCount > 0) {
    warnings.push(`${invalidRowsCount} malformed rows skipped.`);
  }

  return {
    valid: records.length > 0,
    errors: records.length === 0 ? ['No valid customer rows parsed from CSV.'] : [],
    warnings,
    records,
    missingColumnNames: [],
    duplicateIdsInFile,
    invalidRowsCount,
  };
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  // Neutralize spreadsheet formula injection on string values (preserve plain numbers)
  if (typeof val !== 'number' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCustomersToCsv(customers: CustomerRecord[]): string {
  const header = REQUIRED_CSV_COLUMNS.join(',');
  const rows = customers.map((c) =>
    REQUIRED_CSV_COLUMNS.map((col) => escapeCsvCell(c[col])).join(',')
  );
  return [header, ...rows].join('\n');
}
