# Sweety

Sweety is a personal blood glucose journal built with React, Node.js, Express, and PostgreSQL. Log up to four readings per day and review daily, month-to-date, and previous-month reports.

## Run locally

Requirements are Node.js 20.19 or newer, npm, and PostgreSQL. The included Docker Compose setup starts PostgreSQL 17 and creates a dedicated test database on a fresh volume.

```sh
npm ci
cp .env.example .env
docker compose up -d --wait
npm run db:migrate
npm run db:seed
```

If you already run PostgreSQL, create an application database and a separate test database, then set their connection strings in `.env`. If you use an existing Compose volume that predates the test database, create `sweety_test` manually.

Start the API and React development server in separate terminals.

```sh
npm run server
```

```sh
npm run client
```

Open [http://localhost:5173](http://localhost:5173). Sign up or use `demo@sweety.example` with password `SweetyDemo123!`. The seed uses synthetic readings and can be rerun without duplicating a slot.

To serve the compiled React app from Express, run `npm run build` followed by `npm run server` and open [http://localhost:4381](http://localhost:4381). For a deployed HTTPS instance, set `NODE_ENV=production` to enable secure cookies.

### Run the app and database in Docker

```sh
docker compose --profile app up -d --build --wait
docker compose exec app npm run db:seed
```

Open [http://localhost:4381](http://localhost:4381). This profile is for local HTTP use. Stop it with `docker compose --profile app down`.

## Tests

```sh
npm test
```

Unit tests cover calendar dates, time zones, glucose validation, and month boundaries. The HTTP integration tests use `TEST_DATABASE_URL` and cover bcrypt hashing, logout, account isolation, CRUD, concurrent duplicate attempts, and report calculations. With no test database URL, the integration suite is skipped. Use a dedicated test database.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/register` | Create an account with name, email and password |
| POST | `/api/login` | Log in and set a session cookie |
| GET | `/api/me` | Get the signed-in user and the app's current date |
| POST | `/api/logout` | Revoke the current session |
| GET | `/api/readings?date=YYYY-MM-DD` | List readings for a date |
| POST | `/api/readings` | Add a reading |
| PUT | `/api/readings/:id` | Replace a reading |
| DELETE | `/api/readings/:id` | Delete a reading |
| GET | `/api/reports?date=YYYY-MM-DD` | Return all three reports |

Reading inputs are `{ "date": "2026-10-15", "slot": 2, "value": 121 }`. Slots are `0` for fasting, `1` after breakfast, `2` after lunch, and `3` after dinner. Both date-filtered endpoints default to today.

## Screenshots

[Login](docs/login.png) · [Dashboard](docs/dashboard.png) · [Add reading](docs/add-reading.png) · [Mobile dashboard](docs/mobile.png)

![Sweety dashboard with three reports and daily readings](docs/dashboard.png)

## Notes

- Dates are calendar days. The app uses `APP_TIME_ZONE` to determine today and defaults to Asia/Kolkata.
- Month-to-date includes the selected day. Monthly always means the full calendar month preceding the selected date.
- Four valid slot values and a unique constraint on user, date, and slot enforce the daily maximum in PostgreSQL.
- Reports treat all readings equally and display averages to one decimal place.
- With more time, I would add self-service password reset, login rate limiting, expired-session cleanup, and a month-to-date trend chart.
