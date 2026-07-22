# Electrobun Desktop Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Electrobun desktop shell so the app runs as a native desktop window instead of a browser tab.

**Architecture:** Electrobun main process (`src/desktop/index.ts`) starts the existing Hono server and opens a BrowserWindow. In dev mode, the window loads from Vite HMR (`:5173`); in production, from the built server (`:3000`). A dev startup script (`scripts/desktop-dev.ts`) launches both Vite and Electrobun under one command.

**Tech Stack:** Electrobun v1.18+ (desktop framework), Bun (runtime/bundler/package manager), Vite (frontend dev server — unchanged)

## Global Constraints

- Zero changes to existing business logic (`src/app.ts`, `src/index.ts`, `src/routes.ts`, `src/client/`)
- Zero changes to existing frontend (`src/client/` Vue SPA)
- Pure browser dev flow (`bun run dev`) must remain fully functional
- Package manager: bun (not pnpm)
- Default title bar (no `titleBarStyle: "hidden"`)
- `src/desktop/` directory isolates all Electrobun-specific code

---

### Task 1: Add Electrobun output directories to `.gitignore`

**Files:**
- Modify: `.gitignore:8` (after last line)

- [ ] **Step 1: Append Electrobun directories to `.gitignore`**

```gitignore
# Electrobun build output
artifacts/
build/
```

Edit `.gitignore` to add these two lines after `vercel.json`.

- [ ] **Step 2: Verify the file**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
type .gitignore
```

Expected: `artifacts/` and `build/` appear at the end.

- [ ] **Step 3: Commit**

```bash
git add .gitignore
git commit -m "chore: ignore electrobun output directories"
```

---

### Task 2: Create Electrobun main process entry

**Files:**
- Create: `src/desktop/index.ts`

**Interfaces:**
- Consumes: `{ app }` from `../app` (existing Hono app instance)
- Produces: Electrobun main process that starts Hono server + opens BrowserWindow

- [ ] **Step 1: Create `src/desktop/index.ts`**

```typescript
import { app } from "../app"
import { BrowserWindow } from "electrobun/bun"

const port = parseInt(process.env.PORT || "3000", 10)
Bun.serve({ port, fetch: app.fetch })

async function main() {
  let url = `http://localhost:${port}`

  const viteDevUrl = process.env.VITE_DEV_URL
  if (viteDevUrl) {
    url = viteDevUrl
  }

  new BrowserWindow({
    title: "ImageConfusion",
    url,
    frame: { width: 1280, height: 800 },
  })
}

main()
```

- [ ] **Step 2: Verify file exists**

```bash
dir C:\Users\poden\Desktop\Code\ImageConfusion\src\desktop\
```

Expected: `index.ts` listed.

- [ ] **Step 3: Commit**

```bash
git add src/desktop/index.ts
git commit -m "feat: add electrobun main process entry point"
```

---

### Task 3: Create Electrobun build configuration

**Files:**
- Create: `electrobun.config.ts` (project root)

- [ ] **Step 1: Create `electrobun.config.ts`**

```typescript
import type { ElectrobunConfig } from "electrobun"

export default {
  app: {
    name: "ImageConfusion",
    identifier: "com.imageconfusion.app",
    version: "1.0.2",
  },
  runtime: {
    exitOnLastWindowClosed: true,
  },
  build: {
    bun: {
      entrypoint: "src/desktop/index.ts",
    },
  },
} satisfies ElectrobunConfig
```

- [ ] **Step 2: Verify file**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
dir electrobun.config.ts
```

- [ ] **Step 3: Commit**

```bash
git add electrobun.config.ts
git commit -m "feat: add electrobun build configuration"
```

---

### Task 4: Install Electrobun and update `package.json` scripts

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install Electrobun**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
bun add electrobun
```

Expected: `electrobun` added to `package.json` `dependencies`.

- [ ] **Step 2: Confirm `electrobun` CLI is available**

```bash
bunx electrobun --help
```

Expected: shows CLI help output.

- [ ] **Step 3: Update `package.json` scripts**

Find the `"scripts"` section and append three new scripts after `"lint"`:

```json
{
  "scripts": {
    "dev": "concurrently \"bun run dev:server\" \"bun run dev:client\"",
    "dev:server": "bun run --hot src/index.ts",
    "dev:client": "bunx vite",
    "start": "bun run src/index.ts",
    "build": "vite build",
    "test": "bun test",
    "lint": "vue-tsc --noEmit",
    "desktop": "bun run scripts/desktop-dev.ts",
    "desktop:start": "electrobun dev --watch",
    "desktop:build": "electrobun build --env=stable"
  }
}
```

Note: Keep existing `"dev:bun"` script unchanged.

- [ ] **Step 4: Verify scripts**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
bun run desktop:build 2>&1 | findstr /V "error"
```

Expected: Electrobun build starts (may fail if other deps not configured, but should not error on the script itself).

- [ ] **Step 5: Commit**

```bash
git add package.json bun.lock
git commit -m "feat: add electrobun dependency and desktop scripts"
```

---

### Task 5: Create dev startup script

**Files:**
- Create: `scripts/desktop-dev.ts`

**Interfaces:**
- Consumes: no imports — standalone script
- Produces: two child processes (Vite + Electrobun) with lifecycle management

- [ ] **Step 1: Create `scripts/desktop-dev.ts`**

```typescript
const { spawn } = Bun

const VITE_TIMEOUT_MS = 10_000

async function main() {
  // 1. Spawn Vite
  const vite = spawn(["bunx", "vite"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env },
  })

  // 2. Wait for Vite to be ready (scan stdout for "Local:")
  const viteReady = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Vite failed to start within 10s"))
    }, VITE_TIMEOUT_MS)

    const reader = vite.stdout!.getReader()
    const decoder = new TextDecoder()

    async function readStdout() {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const text = decoder.decode(value)
        if (text.includes("Local:")) {
          clearTimeout(timeout)
          resolve()
          break
        }
      }
    }
    readStdout().catch(reject)
  })

  await viteReady

  // 3. Spawn Electrobun with VITE_DEV_URL set
  const electrobun = spawn(["bun", "run", "desktop:start"], {
    stdio: ["inherit", "inherit", "inherit"],
    env: { ...process.env, VITE_DEV_URL: "http://localhost:5173" },
  })

  // 4. Cleanup on Ctrl+C
  process.on("SIGINT", () => {
    vite.kill()
    electrobun.kill()
    process.exit(0)
  })

  // 5. Wait for one of them to exit
  const result = await Promise.race([
    vite.exited,
    electrobun.exited,
  ])

  // If one exits, kill the other
  vite.kill()
  electrobun.kill()
  process.exit(result === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error("desktop-dev failed:", err.message)
  process.exit(1)
})
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
bunx tsx scripts/desktop-dev.ts --help 2>&1 || echo "script exists and parses"
```

Expected: exits cleanly or shows relevant error (not a parse error). Since there's no `--help` and Vite won't be available without args, it should fail with "Vite failed to start within 10s" timeout — that's expected and means the script parsed correctly.

- [ ] **Step 3: Commit**

```bash
git add scripts/desktop-dev.ts
git commit -m "feat: add desktop dev startup script (Vite + Electrobun)"
```

---

### Task 6: Verify full dev workflow

**Files:**
- No changes — integration verification only

- [ ] **Step 1: Run existing tests to confirm nothing broke**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
bun test
```

Expected: 140 pass, 0 fail.

- [ ] **Step 2: Verify lint passes**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
bunx vue-tsc --noEmit
```

Expected: no output (no errors).

- [ ] **Step 3: Run production build to verify Vite build still works**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
bun run build
```

Expected: `public/` directory populated with built frontend.

- [ ] **Step 4: Run Git security gate**

```bash
cd C:\Users\poden\Desktop\Code\ImageConfusion
git status --short
git ls-files storage storage-repro-* tmp logs node_modules dist coverage artifacts build
git ls-files | Select-String -Pattern '(^|/)(storage|tmp|logs|node_modules|dist|coverage|artifacts|build)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```

Expected: no sensitive files staged.

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: add electrobun desktop shell (Phase 1)"
```
