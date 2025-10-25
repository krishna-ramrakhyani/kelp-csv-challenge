const fs = require('fs');
const readline = require('readline');
const db = require('../config/db');

/**
 * Sets a nested property on an object using a dot-notation path.
 * Example: setNestedProperty(obj, 'a.b.c', 10) -> obj = { a: { b: { c: 10 } } }
 * @param {object} obj - The object to modify.
 * @param {string} path - The dot-notation path (e.g., "name.firstName").
 * @param {*} value - The value to set.
 */
function setNestedProperty(obj, path, value) {
  const keys = path.split('.');
  let current = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (!current[key] || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key];
  }

  const finalKey = keys[keys.length - 1];
  const numericValue = Number(value);
  // Store numbers for fields like 'age', otherwise store text
  current[finalKey] = isNaN(numericValue) ? value : numericValue;
}

/**
 * Transforms a parsed JSON row into the format required by the 'users' table.
 * @param {object} jsonRow - The parsed JSON object from a CSV row.
 * @returns {object} - An object with keys { name, age, address, additionalInfo }.
 */
function transformRowForDB(jsonRow) {
  const name = `${jsonRow.name?.firstName || ''} ${jsonRow.name?.lastName || ''}`.trim();
  const age = jsonRow.age || 0;
  const address = jsonRow.address || {};

  const additionalInfo = { ...jsonRow };
  delete additionalInfo.name;
  delete additionalInfo.age;
  delete additionalInfo.address;

  return { name, age, address, additionalInfo };
}

async function generateAgeReport() {
  console.log('\nGenerating age distribution report...');

  const reportQuery = `
    WITH age_data AS (
      SELECT
        CASE
          WHEN age < 20 THEN '< 20'
          WHEN age >= 20 AND age <= 40 THEN '20 to 40'
          WHEN age > 40 AND age <= 60 THEN '40 to 60'
          WHEN age > 60 THEN '> 60'
          ELSE 'N/A'
        END AS "Age-Group"
      FROM users
    )
    SELECT
      "Age-Group",
      (COUNT(*) * 100.0 / (SELECT COUNT(*) FROM users)) AS "% Distribution"
    FROM age_data
    GROUP BY "Age-Group"
    ORDER BY MIN(CASE "Age-Group"
      WHEN '< 20' THEN 1
      WHEN '20 to 40' THEN 2
      WHEN '40 to 60' THEN 3
      WHEN '> 60' THEN 4
      ELSE 5
    END);
  `;

  try {
    const { rows } = await db.query(reportQuery);

    const report = rows.map(row => ({
      'Age-Group': row['Age-Group'],
      '% Distribution': parseFloat(row['% Distribution']).toFixed(2),
    }));

    console.log('\n--- Age Distribution Report ---');
    console.table(report);
    console.log('-------------------------------\n');

  } catch (error) {
    console.error('Error generating age report:', error);
  }
}


async function processCSVAndUpload() {
  const filePath = process.env.CSV_FILE_PATH;
  if (!filePath) {
    throw new Error('CSV_FILE_PATH environment variable is not set.');
  }

  const fileStream = fs.createReadStream(filePath);
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity,
  });

  let headers = [];
  let isFirstLine = true;
  let batch = [];
  const batchSize = 1000;
  let totalRecordsProcessed = 0;

  console.log('Starting CSV processing...');

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    for await (const line of rl) {
      if (isFirstLine) {
        headers = line.split(',');
        isFirstLine = false;
        continue;
      }

      const values = line.split(',');
      if (values.length <= 1) continue;

      const jsonRow = {};
      headers.forEach((header, index) => {
        if (values[index]) {
          setNestedProperty(jsonRow, header, values[index].trim());
        }
      });

      const dbRow = transformRowForDB(jsonRow);
      batch.push(dbRow);
      totalRecordsProcessed++;

      if (batch.length >= batchSize) {
        await insertBatch(client, batch);
        console.log(`Processed and inserted ${totalRecordsProcessed} records...`);
        batch = [];
      }
    }

    if (batch.length > 0) {
      await insertBatch(client, batch);
    }

    await client.query('COMMIT');

    console.log(`\nSuccessfully processed and uploaded ${totalRecordsProcessed} records.`);

    await generateAgeReport();

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error during CSV processing:', error);
    throw new Error('Failed to process CSV file.');
  } finally {
    client.release();
    console.log('Database client released.');
  }
}

/**
 * Inserts a batch of records using an efficient multi-row query.
 * @param {object} client - The Postgres client.
 * @param {Array<object>} batch - An array of row objects to insert.
 */
async function insertBatch(client, batch) {
  const names = batch.map(row => row.name);
  const ages = batch.map(row => row.age);
  const addresses = batch.map(row => JSON.stringify(row.address));
  const additionalInfos = batch.map(row => JSON.stringify(row.additionalInfo));

  const query = `
    INSERT INTO users (name, age, address, additional_info)
    SELECT * FROM UNNEST(
      $1::varchar[],
      $2::int[],
      $3::jsonb[],
      $4::jsonb[]
    )
  `;

  await client.query(query, [names, ages, addresses, additionalInfos]);
}

module.exports = {
  processCSVAndUpload,
};