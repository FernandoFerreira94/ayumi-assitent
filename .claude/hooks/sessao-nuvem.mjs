// SessionStart: só na nuvem, instala o que o container não traz. No PC não faz nada.
import { execSync } from "node:child_process";

if (process.env.CLAUDE_CODE_REMOTE === "true") {
  try {
    execSync("command -v graphify >/dev/null || pip install -q graphifyy", { stdio: "ignore", timeout: 90_000 });
  } catch {
    console.log("Graphify não instalou: rode `pip install graphifyy`.");
  }
}
