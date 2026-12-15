const MAX_CSV_ROWS = 25000;
const MAX_CSV_COLUMNS = 100;
const MAX_CSV_CELL_CHARACTERS = 5000;

function csvError(message, code = 'COURSE_CSV_INVALID') {
  const error = new Error(message);
  error.statusCode = 400;
  error.code = code;
  return error;
}

function parseCsvText(input) {
  const text = String(input || '').replace(/^\uFEFF/, '');
  if (!text.trim()) throw csvError('The CSV source is empty.');

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let afterQuote = false;
  let line = 1;

  const pushField = () => {
    if (field.length > MAX_CSV_CELL_CHARACTERS) {
      throw csvError(`A CSV field exceeds the ${MAX_CSV_CELL_CHARACTERS}-character limit.`);
    }
    row.push(field);
    field = '';
  };

  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
    if (rows.length > MAX_CSV_ROWS) {
      throw csvError(`The CSV source exceeds the ${MAX_CSV_ROWS}-row limit.`, 'COURSE_CSV_ROW_LIMIT');
    }
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        field += character;
        if (character === '\n') line += 1;
        if (character === '\r' && text[index + 1] !== '\n') line += 1;
      }
      continue;
    }

    if (afterQuote) {
      if (character === ' ' || character === '\t') continue;
      if (character === ',') {
        pushField();
        afterQuote = false;
        continue;
      }
      if (character === '\n' || character === '\r') {
        pushRow();
        afterQuote = false;
        if (character === '\r' && text[index + 1] === '\n') index += 1;
        line += 1;
        continue;
      }
      throw csvError(`Unexpected text after a quoted CSV field on line ${line}.`);
    }

    if (character === '"') {
      if (field.length) throw csvError(`A CSV quote appears inside an unquoted field on line ${line}.`);
      inQuotes = true;
    } else if (character === ',') {
      pushField();
    } else if (character === '\n' || character === '\r') {
      pushRow();
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      line += 1;
    } else {
      field += character;
    }
  }

  if (inQuotes) throw csvError(`A quoted CSV field was not closed before line ${line}.`);
  if (field.length || row.length || afterQuote || text.endsWith(',')) pushRow();

  if (!rows.length) throw csvError('The CSV source does not contain any rows.');
  const headers = rows.shift().map((header) => header.trim());
  if (!headers.length || headers.length > MAX_CSV_COLUMNS) {
    throw csvError(`A CSV header must contain 1 to ${MAX_CSV_COLUMNS} columns.`);
  }
  if (headers.some((header) => !header)) throw csvError('Every CSV header column must have a name.');
  const normalizedHeaders = headers.map((header) => header.toLowerCase());
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    throw csvError('CSV header names must be unique.');
  }
  if (!rows.length) throw csvError('The CSV source contains headers but no data rows.');

  const records = rows.map((values, rowIndex) => {
    if (values.length > headers.length) {
      throw csvError(`CSV row ${rowIndex + 2} has more values than the header.`);
    }
    const normalized = [...values];
    while (normalized.length < headers.length) normalized.push('');
    return normalized;
  });

  return { headers, records };
}

function csvRecordsToText({ headers, records }) {
  return records.map((record, index) => {
    const fields = headers.map((header, columnIndex) => `${header}: ${record[columnIndex] || ''}`);
    return `Record ${index + 1}\n${fields.join('\n')}`;
  }).join('\n\n');
}

module.exports = {
  MAX_CSV_BYTES: 10 * 1024 * 1024,
  MAX_CSV_ROWS,
  MAX_CSV_COLUMNS,
  MAX_CSV_CELL_CHARACTERS,
  parseCsvText,
  csvRecordsToText,
};
