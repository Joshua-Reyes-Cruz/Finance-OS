import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const version = process.versions.node.split(".").map(Number);
const supported =
  version[0] > 22 ||
  (version[0] === 22 && (version[1] > 13 || (version[1] === 13 && version[2] >= 0)));

if (!supported) {
  console.error(`Node.js 22.13 or newer is required. Found ${process.versions.node}.`);
  process.exit(1);
}

const envPath = resolve(process.cwd(), ".env.local");
if (!existsSync(envPath)) {
  console.error("Missing .env.local. Run: npm run setup");
  process.exit(1);
}

const contents = readFileSync(envPath, "utf8");
const hasValue = (name) =>
  new RegExp(`^${name}=\\s*\\S+`, "m").test(contents);

const clientReady = hasValue("PLAID_CLIENT_ID");
const sandboxSecretReady =
  hasValue("PLAID_SANDBOX_SECRET") || hasValue("PLAID_SECRET");
const productionSecretReady = hasValue("PLAID_PRODUCTION_SECRET");
const realDataAcknowledged = new RegExp(
  "^FINANCE_OS_REAL_DATA_ACK=I_UNDERSTAND\\s*$",
  "m",
).test(contents);
const oauthReady = hasValue("PLAID_REDIRECT_URI");
const enabled = (name) => new RegExp(`^${name}=\\s*(true|1|yes|on)\\s*$`, "mi").test(contents);

console.log(`Node.js: ready (${process.versions.node})`);
console.log(".env.local: ready");
console.log(`Plaid Client ID: ${clientReady ? "present" : "missing"}`);
console.log(`Plaid Sandbox secret: ${sandboxSecretReady ? "present" : "missing"}`);
console.log(`Plaid Production secret: ${productionSecretReady ? "present" : "not configured"}`);
console.log(`Real-data acknowledgement: ${realDataAcknowledged ? "present" : "not configured"}`);
console.log(`OAuth redirect URI: ${oauthReady ? "present" : "not configured"}`);
console.log(`Real investment-only Link: ${enabled("FINANCE_OS_PLAID_INVESTMENTS_ENABLED") ? "enabled" : "disabled (Sandbox remains available)"}`);
console.log(`Investment transaction history: ${enabled("FINANCE_OS_PLAID_INVESTMENT_HISTORY_ENABLED") ? "enabled" : "disabled (optional billing-aware opt-in)"}`);
console.log("Docker: not required");
console.log(".NET: not required");

if (!clientReady || (!sandboxSecretReady && !(productionSecretReady && realDataAcknowledged))) {
  process.exitCode = 1;
}
