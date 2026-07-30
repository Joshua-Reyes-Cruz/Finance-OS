# GitHub-backed updates

The GitHub repository is the durable source for Finance OS. Local credentials
and financial records are intentionally excluded.

## What Git never uploads

The repository ignores:

```text
.env.local
.finance-os/
node_modules/
*.db
*.db-wal
*.db-shm
```

Never override those ignore rules for a real-data installation.

## One-time transition from the ZIP installation

The safest transition is to clone the repository into a new folder and copy
only the private local state.

1. Stop Finance OS with `Ctrl+C`.
2. Install Git for Windows from <https://git-scm.com/download/win>.
3. Open Command Prompt and run:

```bat
cd /d D:\
git clone https://github.com/Joshua-Reyes-Cruz/Finance-OS.git Finance-OS
```

4. Copy the local configuration and vault from the ZIP installation:

```bat
copy /Y "D:\Finance-OS-local\Finance-OS\.env.local" "D:\Finance-OS\.env.local"
robocopy "D:\Finance-OS-local\Finance-OS\.finance-os" "D:\Finance-OS\.finance-os" /E
```

5. Enter the new repository and start Sandbox:

```bat
cd /d D:\Finance-OS
START_FINANCE_OS.cmd
```

6. Verify that the fake institution still appears before deleting or archiving
   the old ZIP installation.

Do not delete the old folder until both the configuration file and Sandbox
database are verified in the new folder.

## Future updates

Stop Finance OS, then double-click:

```text
UPDATE_FINANCE_OS.cmd
```

The updater performs a fast-forward source update and reinstalls the exact
locked dependency versions. It stops rather than overwrite source files when
local code changes are detected.

The update does not modify `.env.local` or `.finance-os/`.

## Editing the project

Create work on a branch instead of editing `main` directly:

```bat
git switch -c feature/short-description
```

After changes are reviewed and merged, return to `main`:

```bat
git switch main
UPDATE_FINANCE_OS.cmd
```
