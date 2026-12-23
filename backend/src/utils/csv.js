const fs = require('fs');

/**
 * Parser CSV sederhana yang mendukung field dengan tanda kutip ganda,
 * koma di dalam kutip, dan baris kosong. Cukup untuk dataset proyek ini.
 */
function parseCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      values.push(current);
      current = '';
    } else if (char !== '\r') {
      current += char;
    }
  }
  values.push(current);
  return values;
}

function parseCsv(content) {
  const lines = content.split('\n').filter((line) => line.trim() !== '');
  if (!lines.length) return [];

  const headers = parseCsvLine(lines.shift()).map((h) => h.trim());
  return lines.map((line) => {
    const values = parseCsvLine(line);
    const row = {};
    headers.forEach((header, index) => {
      row[header] = (values[index] ?? '').trim();
    });
    return row;
  });
}

function readCsvFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return parseCsv(fs.readFileSync(filePath, 'utf8'));
}

function toBool(value, defaultValue = true) {
  if (value === undefined || value === '') return defaultValue;
  return ['true', '1', 'yes', 'ya'].includes(String(value).toLowerCase());
}

module.exports = { parseCsv, readCsvFile, toBool };
