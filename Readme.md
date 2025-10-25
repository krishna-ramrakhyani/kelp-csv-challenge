# 🧠 Kelp CSV Challenge

A Node.js + Express application that:
1. Parses a complex CSV file (with nested fields and quoted commas),
2. Transforms it into a structured JSON object,
3. Uploads the data into a PostgreSQL database,
4. Prints a report showing **age-group percentage distribution**.

This project prioritizes **readable, maintainable code** and a clear folder structure.

---

## 📁 Project Structure

```
kelp-csv-challenge/
├─ .env.example
├─ .gitignore
├─ package.json
├─ data/
│  └─ users.csv
├─ sql/
│  └─ create_table.sql
└─ src/
   ├─ index.js
   ├─ config/
   │  └─ db.js
   ├─ routes/
   │  └─ upload.js
   └─ services/
      └─ csvService.js
```

---

## ⚙️ Tech Stack

| Component     | Technology / Library |
|----------------|----------------------|
| **Language**   | Node.js (v18+ recommended) |
| **Framework**  | Express.js |
| **Database**   | PostgreSQL |
| **ORM/DB Client** | `pg` |
| **Environment Management** | `dotenv` |
| **File Upload Handling** | `multer` |
| **CSV Parsing** | Custom parser (handles quotes, commas, nested keys) |

---

## 🚀 Setup Instructions

### 1️⃣ Clone the repository
```bash
git clone <your-repo-url>
cd kelp-csv-challenge
```

### 2️⃣ Install dependencies
```bash
npm install
```

> 💡 If you encounter an error with Multer version, install manually:
> ```bash
> npm install multer@^1.4.5-lts.1 --save
> ```

### 3️⃣ Configure environment variables
Copy `.env.example` to `.env` and edit if needed.

---

### 4️⃣ Create the database and table

Start PostgreSQL, then run:
```bash
createdb kelp_csv_db
psql -h localhost -U postgres -d kelp_csv_db -f sql/create_table.sql
```

This creates a table:
```sql
CREATE TABLE IF NOT EXISTS public.users (
  id serial PRIMARY KEY,
  "name" varchar NOT NULL,
  age int4 NOT NULL,
  address jsonb NULL,
  additional_info jsonb NULL
);
```

---

### 5️⃣ Start the server

Development mode (auto-reload):
```bash
npm run start:dev
```

Production:
```bash
npm start
```

Expected output:
```
Server listening on port 3000
Endpoints:
 POST /api/upload (multipart form 'file')
 POST /api/upload/from-config (process configured CSV file)
```

---

## 📤 API Usage

### ▶️ 1. Upload a CSV file
**Endpoint:**
```
POST /api/upload
```
**Form field name:** `file`

Example (using curl):
```bash
curl -F "file=@data/users.csv" http://localhost:3000/api/upload
```

**Response:**
```json
{
  "message": "Upload processed",
  "rowsInserted": 3
}
```

---

### ▶️ 2. Process default CSV (from `.env`)
**Endpoint:**
```
POST /api/upload/from-config
```

Example:
```bash
curl -X POST http://localhost:3000/api/upload/from-config
```

**Response:**
```json
{
  "message": "Configured file processed",
  "rowsInserted": 3
}
```

Console output:
```
Age-Group % Distribution

< 20        : 20.00%
20 to 40    : 60.00%
40 to 60    : 20.00%
> 60        : 0.00%
```

---

## 🧩 Core Logic

| Stage | Responsibility |
|--------|----------------|
| `csvService.js` | Parses each line, handles quoted fields and commas, builds nested JSON |
| `mapRecordToDbRow()` | Converts CSV → DB-ready row (`name`, `age`, `address`, `additional_info`) |
| `batchInsertUsers()` | Batch inserts using parameterized SQL |
| `printAgeDistribution()` | Queries DB to compute and print age group distribution |

---

## 🧠 Assumptions

1. **Mandatory fields:**  
   - `name.firstName`, `name.lastName`, and `age` are always present in the CSV.  
   - Missing or non-numeric `age` is stored as `NULL`.

2. **Mapping Rules:**
   - `name.firstName` + `name.lastName` → single `name` column.  
   - Any key prefixed with `address.` → grouped under the `address` JSON column.  
   - All other keys → stored in `additional_info` (nested structure preserved).

3. **Quoted CSV Handling:**  
   - Double quotes can wrap text that contains commas or newlines.  
   - Escaped quotes `""` inside a field are converted properly.  
   - Unbalanced quotes are handled by line accumulation logic.

4. **Database Assumptions:**  
   - PostgreSQL is accessible with credentials in `.env`.  
   - JSON fields (`address`, `additional_info`) use `jsonb` type.

5. **Performance:**  
   - Uses a configurable `BATCH_SIZE` (default: 1000) for inserts.  
   - Efficient for large CSVs due to line-by-line streaming.

6. **Age Distribution Calculation:**  
   - Calculated over **all rows currently in DB**, not only the latest batch.  
   - Groups: `<20`, `20–40`, `40–60`, `>60`.

---

## 🧪 Example CSV (data/users.csv)

```csv
name.firstName,name.lastName,age,address.line1,address.line2,address.city,address.state,gender,notes
Rohit,Prasad,35,"A-563 Rakshak Society","New Pune Road",Pune,Maharashtra,male,"Loves football, reads during commute"
"Anna","O'Neil",28,"Flat 3, 4th Street","Near Park","Mumbai","Maharashtra",female,"Has a ""quoted"" comment"
John,Doe,17,"1 School Lane",,Springfield,Illinois,male,"Student"
```

---

## 🧰 Useful Commands

| Command | Description |
|----------|-------------|
| `npm start` | Start Express server |
| `npm run start:dev` | Start in dev mode with auto-reload |
| `psql -f sql/create_table.sql` | Create DB table |
| `curl -F "file=@data/users.csv" http://localhost:3000/api/upload` | Upload sample CSV |
| `curl -X POST http://localhost:3000/api/upload/from-config` | Use `.env` CSV config |

---


## 💡 Future Enhancements

- Use **COPY FROM STDIN** for faster bulk loading of huge CSVs.
- Add input validation & error reporting per row.
- Add logging & monitoring (Winston / Pino).
- Unit tests for CSV parser (especially quoted fields and nested keys).
- API documentation using Swagger / OpenAPI.

---

## 🏁 Author
Developed for **Kelp CSV Parsing Challenge**  
Focus: Readability, Correctness, Robust Error Handling

👨‍💻 Author: Krishna Ramrakhyani  
📧 Contact: <ramrakhyanikrishna@gmail.com>  
🗓️ Date: October 2025

---
