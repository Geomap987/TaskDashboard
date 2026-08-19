# TaskDashboard

A client-rendered React Kanban MVP. Data is intentionally kept in memory and resets on refresh.

## Run locally

### Windows PowerShell

Use `npm.cmd` if PowerShell reports that `npm.ps1` cannot be loaded because
running scripts is disabled. From the repository root, run:

```powershell
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run dev
```

Alternatively, run `cd frontend` first and then use `npm.cmd install` and
`npm.cmd run dev`.

### macOS, Linux, or Command Prompt

```sh
cd frontend
npm install
npm run dev
```

## Verify

```sh
npm run lint
npm test
npm run test:e2e
npm run build
```

In Windows PowerShell, replace `npm` with `npm.cmd` in these commands.
