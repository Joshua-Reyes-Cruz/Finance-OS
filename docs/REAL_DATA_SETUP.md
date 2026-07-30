# Real-data setup

Finance OS can connect real institutions while the application, database, and
Plaid access tokens remain on your computer. Plaid still processes the
institution connection and sends authorized data to the local application.

Do not enter a real bank username or password into Sandbox. Real institution
authentication must happen inside Plaid Link or the institution's own OAuth
page.

## Safety boundary

Real-data mode is deliberately separate from Sandbox:

| Item | Sandbox | Real data |
| --- | --- | --- |
| Launcher | `START_FINANCE_OS.cmd` | `START_REAL_DATA.cmd` |
| Plaid host | `sandbox.plaid.com` | `production.plaid.com` |
| Secret | `PLAID_SANDBOX_SECRET` | `PLAID_PRODUCTION_SECRET` |
| Database | `.finance-os/finance-os.db` | `.finance-os/real/finance-os.db` |
| Encryption key | `.finance-os/token.key` | `.finance-os/real/token.key` |
| Institution login | Fake Plaid credentials | Plaid or bank OAuth |

Each database records its connection mode. Finance OS refuses to open a
Sandbox database in real mode or a real database in Sandbox mode, even if a
path is accidentally misconfigured.

## 1. Verify Sandbox first

Before using real data, confirm that:

- a fake institution connects successfully;
- Overview, Accounts, and Transactions show synchronized data;
- `Sync now` completes; and
- stopping and restarting Finance OS preserves the fake connection.

## 2. Obtain Plaid real-data access

Apply for a Trial or Production plan in the Plaid Dashboard. Trial eligibility,
institution availability, product access, and pricing are controlled by Plaid.
Select the personal-finance use case in Link Customization when Plaid requests
it.

Do not create throwaway Production Items. Plaid Trial Item limits may count an
institution connection even after it is removed.

## 3. Configure the private local file

Stop Finance OS with `Ctrl+C`. Open `.env.local` and add:

```dotenv
PLAID_CLIENT_ID=your_client_id
PLAID_PRODUCTION_SECRET=your_production_secret
FINANCE_OS_REAL_DATA_ACK=I_UNDERSTAND
```

Keep the existing Sandbox secret. Finance OS selects the correct secret based
on the launcher.

Never put the Production secret in GitHub, chat, screenshots, browser code, or
the hosted demo.

## 4. Configure OAuth when required

Finance OS includes an OAuth continuation page at:

```text
/oauth
```

When Plaid returns to an HTTPS address on another origin, that page immediately
relays the unmodified Plaid `oauth_state_id` URL back to
`http://127.0.0.1:3000/oauth`. The temporary Link token remains in local browser
storage and is never placed in the public callback URL. Requests arriving
through the configured public OAuth hostname are blocked from all local
`/api/*` and `/health` routes.

If the institution requires a redirect URI:

1. Create an HTTPS address you control that reaches the `/oauth` route.
2. Register the exact address in Plaid Dashboard under
   **Developers → API → Allowed redirect URIs**.
3. Add the same exact value to `.env.local`:

```dotenv
PLAID_REDIRECT_URI=https://your-controlled-domain.example/oauth
```

Production redirect URIs must use HTTPS. Do not expose the entire local
dashboard through an unrestricted public tunnel. A tunnel or relay must be
restricted and reviewed before real financial data is connected.

Desktop Plaid Link can support some OAuth institutions through a popup without
a configured redirect URI, but institution behavior varies. The Local setup
screen shows whether an explicit OAuth return is configured.

## 5. Start the isolated real-data vault

Double-click:

```text
START_REAL_DATA.cmd
```

Open:

```text
http://127.0.0.1:3000/setup
```

Before selecting **Connect real account**, verify:

- Current mode says **Real-data setup**;
- Plaid environment says **production**;
- storage says **Isolated real-data vault**; and
- the credential check is ready.

The first successful connection encrypts the Plaid access token with
AES-256-GCM and writes normalized data to the real-data SQLite database.

## 6. Return to Sandbox safely

Stop the real-data process with `Ctrl+C`, then use:

```text
START_FINANCE_OS.cmd
```

The fake accounts will reappear from the Sandbox vault. The real-data database
is not opened or modified.

## Local security checklist

- Enable BitLocker for the D: drive.
- Use a strong Windows login and automatic screen lock.
- Keep Windows, Node.js, and browser security updates current.
- Do not place the Finance OS folder inside OneDrive or another synced folder.
- Do not copy `.env.local`, `.finance-os`, database files, or key files to
  GitHub.
- Back up the database only together with its corresponding encryption key, in
  an intentionally encrypted backup.
- Stop Finance OS when it is not being used.
