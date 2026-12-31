/**
 * Pure CSV parsing and Letterboxd schema validation.
 *
 * @typedef {{ values: string[], line: number }} CSVRecord
 * @typedef {{ type: string, file: string, line: number|null, message: string }} CSVImportIssue
 * @typedef {{ rows: Record<string, string>[], issues: CSVImportIssue[] }} CSVValidationResult
 */

const FILE_SCHEMAS = {
  diary: { label: 'Diary', required: ['Name'] },
  ratings: { label: 'Ratings', required: ['Name'] },
  reviews: { label: 'Reviews', required: ['Name'] },
  watched: { label: 'Watched', required: ['Name'] },
  watchlist: { label: 'Watchlist', required: ['Name'] },
  likes: { label: 'Likes', required: ['Name'] },
  profile: { label: 'Profile', required: ['Username'] }
};

const HEADER_HINTS = new Set([
  'name', 'title', 'watched date', 'rating', 'letterboxd uri',
  'uri', 'username', 'favorite films'
]);

function normalizeHeader(value) {
  return value.replace(/^\uFEFF/, '').trim().toLowerCase();
}

function identifyFile(path) {
  const normalized = path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const base = normalized.split('/').pop();
  if (normalized === 'likes/films.csv' || normalized.endsWith('/likes/films.csv')) return 'likes';
  return Object.keys(FILE_SCHEMAS).find((name) => base === `${name}.csv`) || null;
}

/**
 * Detect a supported CSV byte-order mark. CSV files without a BOM are UTF-8.
 *
 * @param {Uint8Array} prefix First bytes from a CSV file.
 * @returns {{ encoding: 'utf-8'|'utf-16le'|'utf-16be', bomLength: number }}
 */
export function detectCSVEncoding(prefix) {
  if (!(prefix instanceof Uint8Array)) {
    throw new TypeError('CSV encoding detection requires a Uint8Array.');
  }
  if (prefix[0] === 0xff && prefix[1] === 0xfe) return { encoding: 'utf-16le', bomLength: 2 };
  if (prefix[0] === 0xfe && prefix[1] === 0xff) return { encoding: 'utf-16be', bomLength: 2 };
  if (prefix[0] === 0xef && prefix[1] === 0xbb && prefix[2] === 0xbf) {
    return { encoding: 'utf-8', bomLength: 3 };
  }
  return { encoding: 'utf-8', bomLength: 0 };
}

/**
 * Create an incremental CSV parser. Calling write with successive text chunks
 * produces the same result as parsing their concatenation.
 *
 * @returns {{ write: (chunk: string) => void, finish: () => { records: CSVRecord[], issues: CSVImportIssue[] } }}
 */
export function createCSVParser() {
  const records = [];
  const issues = [];
  let row = [];
  let field = '';
  let line = 1;
  let rowStartLine = 1;
  let inQuotes = false;
  let quotePending = false;
  let afterQuote = false;
  let skipNextLF = false;
  let firstCharacter = true;

  const recordIssue = (type, issueLine, message) => {
    issues.push({ type, file: '', line: issueLine, message });
  };

  const finishRow = () => {
    row.push(field);
    if (row.some((value) => value.trim().length > 0)) {
      records.push({ values: row, line: rowStartLine });
    }
    row = [];
    field = '';
    afterQuote = false;
    rowStartLine = line + 1;
  };

  const consumeOutsideQuote = (character) => {
    if (afterQuote && character !== ',' && character !== '\r' && character !== '\n') {
      if (!/\s/.test(character)) {
        recordIssue('malformed-quote', rowStartLine, 'Unexpected character after a closing quote.');
      }
      return;
    }
    if (character === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        recordIssue('malformed-quote', rowStartLine, 'Unexpected quote inside an unquoted field.');
        field += character;
      }
    } else if (character === ',') {
      row.push(field);
      field = '';
      afterQuote = false;
    } else if (character === '\r' || character === '\n') {
      finishRow();
      line++;
      rowStartLine = line;
      skipNextLF = character === '\r';
    } else {
      field += character;
      afterQuote = false;
    }
  };

  return {
    write(chunk) {
      if (typeof chunk !== 'string') {
        throw new TypeError('CSV parser chunks must be strings.');
      }
      for (const character of chunk) {
        if (firstCharacter) {
          firstCharacter = false;
          if (character === '\uFEFF') continue;
        }
        if (skipNextLF) {
          skipNextLF = false;
          if (character === '\n') continue;
        }
        if (inQuotes) {
          if (quotePending) {
            quotePending = false;
            if (character === '"') {
              field += '"';
              continue;
            }
            inQuotes = false;
            afterQuote = true;
            consumeOutsideQuote(character);
            continue;
          }
          if (character === '"') {
            quotePending = true;
          } else if (character === '\r') {
            field += '\n';
            line++;
            skipNextLF = true;
          } else if (character === '\n') {
            field += character;
            line++;
          } else {
            field += character;
          }
          continue;
        }
        consumeOutsideQuote(character);
      }
    },
    finish() {
      if (quotePending) {
        quotePending = false;
        inQuotes = false;
        afterQuote = true;
      } else if (inQuotes) {
        recordIssue('unterminated-quote', rowStartLine, 'Quoted field was not closed before the end of the file.');
      }
      if (row.length > 0 || field.length > 0) {
        row.push(field);
        if (row.some((value) => value.trim().length > 0)) {
          records.push({ values: row, line: rowStartLine });
        }
      }
      return { records, issues };
    }
  };
}

/**
 * Validate parsed records against the recognized Letterboxd file schema.
 * Malformed rows are reported and skipped while valid rows remain importable.
 *
 * @param {CSVRecord[]} records Parsed non-empty CSV records.
 * @param {CSVImportIssue[]} parseIssues Syntax issues emitted by the parser.
 * @param {string} fileName Source file path, used to select a known schema.
 * @returns {CSVValidationResult}
 */
export function validateCSVRecords(records, parseIssues, fileName) {
  const issues = parseIssues.map((issue) => ({ ...issue, file: fileName }));
  if (records.length === 0) {
    issues.push({
      type: 'empty-file',
      file: fileName,
      line: null,
      message: 'The file is empty or contains no CSV data.'
    });
    return { rows: [], issues };
  }

  let headerIndex = records.findIndex(({ values }) =>
    values.some((value) => HEADER_HINTS.has(normalizeHeader(value)))
  );
  if (headerIndex < 0 || headerIndex > 9) headerIndex = 0;

  const headerRecord = records[headerIndex];
  const headers = headerRecord.values.map((value) => value.replace(/^\uFEFF/, '').trim());
  const schemaName = identifyFile(fileName);
  const schema = schemaName ? FILE_SCHEMAS[schemaName] : null;
  const normalizedHeaders = headers.map(normalizeHeader);
  const missingHeaders = (schema?.required || []).filter(
    (required) => !normalizedHeaders.includes(normalizeHeader(required))
  );

  if (headers.some((header) => !header)) {
    issues.push({
      type: 'schema',
      file: fileName,
      line: headerRecord.line,
      message: 'The header row contains an empty column name.'
    });
  }
  const duplicateHeaders = headers.filter((header, index) =>
    header && normalizedHeaders.indexOf(normalizeHeader(header)) !== index
  );
  if (duplicateHeaders.length > 0) {
    issues.push({
      type: 'schema',
      file: fileName,
      line: headerRecord.line,
      message: `Duplicate column name${duplicateHeaders.length > 1 ? 's' : ''}: ${[...new Set(duplicateHeaders)].join(', ')}.`
    });
  }
  if (missingHeaders.length > 0) {
    const schemaLabel = schema?.label || 'CSV';
    issues.push({
      type: 'schema',
      file: fileName,
      line: headerRecord.line,
      message: `Missing required ${schemaLabel} column${missingHeaders.length > 1 ? 's' : ''}: ${missingHeaders.join(', ')}.`
    });
  }
  if (missingHeaders.length > 0 || headers.some((header) => !header) || duplicateHeaders.length > 0) {
    return { rows: [], issues };
  }

  const invalidLines = new Set(issues
    .filter((issue) => issue.type === 'malformed-quote' || issue.type === 'unterminated-quote')
    .map((issue) => issue.line));
  const rows = [];
  for (const record of records.slice(headerIndex + 1)) {
    if (record.values.length !== headers.length) {
      issues.push({
        type: 'row-shape',
        file: fileName,
        line: record.line,
        message: `Expected ${headers.length} columns but found ${record.values.length}; row skipped.`
      });
      continue;
    }
    if (invalidLines.has(record.line)) continue;
    const values = Object.fromEntries(headers.map((header, index) => [
      header,
      record.values[index].trim()
    ]));
    const missingValue = schema?.required.find((required) =>
      !String(values[required] || '').trim()
    );
    if (missingValue) {
      issues.push({
        type: 'row-validation',
        file: fileName,
        line: record.line,
        message: `Missing required value for ${missingValue}; row skipped.`
      });
      continue;
    }
    rows.push(values);
  }

  return { rows, issues };
}

/**
 * Parse and validate an iterable of decoded text chunks without depending on
 * browser, file, or network APIs.
 *
 * @param {Iterable<string>} chunks CSV text chunks.
 * @param {string} fileName Source file path.
 * @returns {CSVValidationResult}
 */
export function parseAndValidateCSVChunks(chunks, fileName) {
  const parser = createCSVParser();
  for (const chunk of chunks) parser.write(chunk);
  const { records, issues } = parser.finish();
  return validateCSVRecords(records, issues, fileName);
}
