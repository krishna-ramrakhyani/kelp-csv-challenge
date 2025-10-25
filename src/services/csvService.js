const fs = require('fs');
const readline = require('readline');
const path = require('path');
const { pool } = require('../config/db');

const DEFAULT_BATCH_SIZE = parseInt(process.env.BATCH_SIZE || '1000', 10);

/**
 * Parse a CSV line into array of fields.
 * Handles quoted fields (") which may contain commas or escaped quotes.
 */
function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      // If double quote and next char is also quote -> escaped quote
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === ',' && !inQuotes) {
      fields.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  fields.push(current);
  return fields.map(f => f.trim());
}

/**
 * Set a deep path (a.b.c) into object creating intermediate objects as needed.
 */
function setDeep(target, dottedPath, value) {
  const parts = dottedPath.split('.');
  let cursor = target;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i === parts.length - 1) {
      cursor[part] = value;
    } else {
      if (!Object.prototype.hasOwnProperty.call(cursor, part) || typeof cursor[part] !== 'object') {
        cursor[part] = {};
      }
      cursor = cursor[part];
    }
  }
}

/**
 * Convert a flat record (headerKeys -> values) into mapped DB fields:
 * - name: concat name.firstName + ' ' + name.lastName
 * - age: integer
 * - address: any address.* props as nested object (JSON)
 * - additional_info: everything else (nested)
 */
function mapRecordToDbRow(flatRecord) {
  const addressObject = {};
  const additionalInfo = {};

  // mandatory fields
  const firstName = flatRecord['name.firstName'] || '';
  const lastName = flatRecord['name.lastName'] || '';
  const ageRaw = flatRecord['age'] || '';
  const age = ageRaw === '' ? null : parseInt(ageRaw, 10);

  // build address and additional_info by inspecting other keys
  for (const key of Object.keys(flatRecord)) {
    if (key === 'name.firstName' || key === 'name.lastName' || key === 'age') continue;
    const value = flatRecord[key];

    if (key.startsWith('address.')) {
      const subPath = key.substring('address.'.length);
      setDeep(addressObject, subPath, value === '' ? null : value);
    } else {
      // everything else goes into additional_info nested as necessary
      setDeep(additionalInfo, key, value === '' ? null : value);
    }
  }

  const fullName = `${firstName}`.trim() + (lastName ? ` ${lastName}` : '');
  return {
    name: fullName,
    age,
    address: Object.keys(addressObject).length ? addressObject : null,
    additional_info: Object.keys(additionalInfo).length ? additionalInfo : null
  };
}

/**
 * Batch insert rows (array of objects with name, age, address, additional_info)
 */
async function batchInsertUsers(rows) {
  if (!rows.length) return 0;
  const columns = ['"name"', 'age', 'address', 'additional_info'];
  // build parameterized multi-row query
  const valuesClause = [];
  const params = [];
  let paramIndex = 1;
  for (const r of rows) {
    valuesClause.push(`($${paramIndex++}, $${paramIndex++}, $${paramIndex++}::jsonb, $${paramIndex++}::jsonb)`);
    params.push(r.name);
    params.push(r.age);
    params.push(r.address ? JSON.stringify(r.address) : null);
    params.push(r.additional_info ? JSON.stringify(r.additional_info) : null);
  }

  const sql = `INSERT INTO public.users (${columns.join(',')}) VALUES ${valuesClause.join(',')};`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql, params);
    await client.query('COMMIT');
    return rows.length;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Compute age distribution for all users in DB and print to console.
 * Age groups: <20, 20-40, 40-60, >60
 */
async function printAgeDistribution() {
  const res = await pool.query('SELECT age FROM public.users WHERE age IS NOT NULL;');
  const ages = res.rows.map(r => r.age).filter(a => typeof a === 'number' && !Number.isNaN(a));
  const total = ages.length || 1; // avoid div by zero

  const groups = { under20: 0, from20to40: 0, from40to60: 0, over60: 0 };
  for (const a of ages) {
    if (a < 20) groups.under20++;
    else if (a >= 20 && a <= 40) groups.from20to40++;
    else if (a > 40 && a <= 60) groups.from40to60++;
    else groups.over60++;
  }

  console.log('\nAge-Group % Distribution\n');
  console.log(`< 20        : ${((groups.under20 / total) * 100).toFixed(2)}%`);
  console.log(`20 to 40    : ${((groups.from20to40 / total) * 100).toFixed(2)}%`);
  console.log(`40 to 60    : ${((groups.from40to60 / total) * 100).toFixed(2)}%`);
  console.log(`> 60        : ${((groups.over60 / total) * 100).toFixed(2)}%\n`);
}

/**
 * Main entry: process CSV file at path (streamed), batch-insert, then print report.
 * returns number of rows inserted.
 */
async function processCsvFile(filePath, batchSize = DEFAULT_BATCH_SIZE) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`CSV file not found at path: ${filePath}`);
  }

  const readStream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: readStream, crlfDelay: Infinity });

  let headerKeys = null;
  const batchRows = [];
  let insertedCount = 0;
  let leftoverLine = ''; // used when a CSV record has newlines inside quotes

  for await (const rawLine of rl) {
    // We must handle lines that are possibly part of a quoted field containing newlines.
    let line = rawLine;
    if (leftoverLine) {
      line = leftoverLine + '\n' + rawLine;
      leftoverLine = '';
    }

    // Quick check: ensure quotes are balanced in this candidate line. If not balanced -> keep accumulating
    const quoteCount = (line.match(/"/g) || []).length;
    if (quoteCount % 2 !== 0) {
      // open quote without closing - accumulate and continue
      leftoverLine = line;
      continue;
    }

    // if header not read yet, parse header
    if (!headerKeys) {
      headerKeys = parseCsvLine(line);
      continue;
    }

    // parse data line
    const fields = parseCsvLine(line);
    // If number of fields mismatch header length, try to accumulate as well (defensive)
    if (fields.length !== headerKeys.length) {
      // maybe newlines inside quotes led to splitting incorrectly; try to accumulate
      leftoverLine = line;
      continue;
    }

    // build flatRecord
    const flatRecord = {};
    for (let i = 0; i < headerKeys.length; i++) {
      flatRecord[headerKeys[i]] = fields[i];
    }

    const dbRow = mapRecordToDbRow(flatRecord);
    if (insertedCount < 3) {
      console.log('Converted JSON:', JSON.stringify(dbRow, null, 2));
    }
    batchRows.push(dbRow);

    if (batchRows.length >= batchSize) {
      const inserted = await batchInsertUsers(batchRows.splice(0));
      insertedCount += inserted;
      // continue loop
    }
  }

  // flush remaining
  if (batchRows.length) {
    const inserted = await batchInsertUsers(batchRows.splice(0));
    insertedCount += inserted;
  }

  // print the age distribution across *all* users in DB
  await printAgeDistribution();

  return insertedCount;
}

module.exports = { processCsvFile, parseCsvLine, mapRecordToDbRow };