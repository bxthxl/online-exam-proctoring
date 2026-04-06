# Environment Setup

Use [.env.example](/C:/work/online-exam-proctoring/.env.example) as the template for local development.

## 1. Create the local `.env`

Copy `.env.example` to `.env` in the project root.

Example:

```powershell
Copy-Item .env.example .env
```

## 2. Set the required values

Update `.env` with the correct values for the target machine:

```env
NODE_ENV=development
PORT=5000
AUTH_JWT_SECRET=replace-with-a-long-random-secret
VITE_ANALYTICS_ENDPOINT=
VITE_ANALYTICS_WEBSITE_ID=
DATABASE_URL=mysql://root:your_password@localhost:3306/online_exam_db
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=online_exam_db
```

Notes:

- `AUTH_JWT_SECRET` must be replaced with a long random secret unique to that environment.
- `DATABASE_URL` and `DB_PASSWORD` must match the actual MySQL password on that machine.
- Keep `DB_HOST=localhost` and `DB_PORT=3306` unless MySQL is running elsewhere.
- `VITE_ANALYTICS_ENDPOINT` and `VITE_ANALYTICS_WEBSITE_ID` can stay blank if analytics are not configured.

## 3. Prepare MySQL

Make sure MySQL is running and create the application database:

```sql
CREATE DATABASE online_exam_db;
```

Use a MySQL user with permission to read and write that database.

## 4. Start the app

Once `.env` is configured and MySQL is running, install dependencies and start the app using the project's normal workflow.

## 5. Troubleshooting

- If exam start fails with database errors, confirm the app is pointed at the expected database.
- If login fails after setup, verify `AUTH_JWT_SECRET` is present and not empty.
- If the app cannot connect to MySQL, recheck `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`.
