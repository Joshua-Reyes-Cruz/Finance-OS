import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const examplePath = resolve(root, ".env.example");
const localPath = resolve(root, ".env.local");
const dataPath = resolve(root, ".finance-os");

if (!existsSync(examplePath)) {
  console.error("Run this command from the Finance OS project folder.");
  process.exit(1);
}

mkdirSync(dataPath, { recursive: true });

if (!existsSync(localPath)) {
  copyFileSync(examplePath, localPath);
  console.log("Created .env.local and the private .finance-os folder.");
} else {
  console.log(".env.local already exists, so it was not changed.");
}

console.log("");
console.log("Next:");
console.log("1. Open .env.local in a text editor.");
console.log("2. Fill in PLAID_CLIENT_ID and PLAID_SANDBOX_SECRET.");
console.log("3. Run START_FINANCE_OS.cmd for isolated Sandbox data.");
console.log("4. After Trial approval, configure the Production fields and run START_REAL_DATA.cmd.");
console.log("5. Open http://127.0.0.1:3000/setup.");
