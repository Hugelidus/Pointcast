import { defineConfig } from "@playwright/test";
import { PORT_A, PORT_B } from "./e2e/support/paths";

/**
 * End-to-end tests of the built extension in headless Chromium (`pnpm e2e` builds it first).
 * The playground is served on two ports to prove host matching ignores the port (D8).
 */
export default defineConfig({
  testDir: "e2e",
  // Each test launches its own browser with fake media devices; running them one at a time
  // keeps the machine responsive and avoids competing for the two fixed ports.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  forbidOnly: !!process.env["CI"],
  reporter: [["list"]],
  webServer: [PORT_A, PORT_B].map((port) => ({
    // Bound to "::" so the same server answers on 127.0.0.1, localhost and [::1] (Node's
    // IPv6 sockets are dual-stack by default). -c-1 disables caching; -s keeps logs quiet.
    command: `node node_modules/http-server/bin/http-server playground -p ${port} -a :: -c-1 -s`,
    url: `http://127.0.0.1:${port}/index.html`,
    // Never test against some other server that happens to be on these ports.
    reuseExistingServer: false,
    timeout: 20_000,
  })),
});
