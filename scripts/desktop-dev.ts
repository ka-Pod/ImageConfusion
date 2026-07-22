const { spawn } = Bun
import { existsSync } from "fs"
import { resolve } from "path"

const VITE_TIMEOUT_MS = 15_000
const VITE_PORT = 5173

function checkCli(): string | null {
  const candidates = [
    resolve("node_modules/electrobun/bin/electrobun.exe"),
    resolve("node_modules/electrobun/.cache/electrobun.exe"),
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return null
}

async function freePort(port: number) {
  // Windows: find PID holding port and kill it
  const proc = spawn(["netstat", "-ano"], { stdout: "pipe" })
  const reader = proc.stdout.getReader()
  const decoder = new TextDecoder()
  let output = ""
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    output += decoder.decode(value)
  }
  const lines = output.split("\n")
  for (const line of lines) {
    if (line.includes(`:${port}`) && line.includes("LISTENING")) {
      const parts = line.trim().split(/\s+/)
      const pid = parseInt(parts[parts.length - 1], 10)
      if (!isNaN(pid) && pid > 0) {
        spawn(["taskkill", "/F", "/PID", String(pid)])
      }
    }
  }
  // Small wait for OS to release the port
  await Bun.sleep(500)
}

async function main() {
  await freePort(VITE_PORT)

  const cliPath = checkCli()
  if (!cliPath) {
    console.error("Electrobun CLI not found. GitHub is blocked on this network.")
    console.error("")
    console.error("To install manually on a network with GitHub access:")
    console.error("  bun run scripts/install-electrobun-cli.ts")
    console.error("")
    console.error("Or download and extract manually:")
    console.error("  https://github.com/blackboardsh/electrobun/releases/download/v1.18.1/electrobun-cli-win-x64.tar.gz")
    console.error("  → extract to: node_modules/electrobun/.cache/")
    console.error("")
    console.error("Falling back to browser dev mode at http://localhost:5173")
    console.error("")
    // Start just Vite for browser dev
    const fallbackVite = spawn(["bunx", "vite", "--port", String(VITE_PORT)], {
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
      env: { ...process.env },
    })
    process.on("SIGINT", () => { fallbackVite.kill(); process.exit(0) })
    await fallbackVite.exited
    return
  }

  // 1. Spawn Vite
  const vite = spawn(["bunx", "vite", "--port", String(VITE_PORT)], {
    stdout: "pipe",
    stderr: "inherit",
    env: { ...process.env },
  })

  // 2. Wait for Vite to be ready, extract the actual URL
  let viteUrl = `http://localhost:${VITE_PORT}`

  const viteReady = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Vite failed to start within ${VITE_TIMEOUT_MS}ms`))
    }, VITE_TIMEOUT_MS)

    const reader = vite.stdout!.getReader()
    const decoder = new TextDecoder()

    async function readStdout() {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const raw = decoder.decode(value)
        const text = raw.replace(/\u001b\[[0-9;]*m/g, '')
        // Match "Local:   http://localhost:PORT/"
        const match = text.match(/Local:\s+(https?:\/\/[^\s/]+)/)
        if (match) {
          viteUrl = match[1]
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
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env, VITE_DEV_URL: viteUrl },
  })

  // 4. Cleanup on Ctrl+C — kill entire process tree on Windows
  let cleaningUp = false
  function cleanup() {
    if (cleaningUp) return
    cleaningUp = true
    try { vite.kill() } catch {}
    try { electrobun.kill() } catch {}
  }

  process.on("SIGINT", () => {
    cleanup()
    process.exit(0)
  })
  process.on("SIGTERM", () => {
    cleanup()
    process.exit(0)
  })

  // 5. Wait for one of them to exit
  const result = await Promise.race([vite.exited, electrobun.exited])

  cleanup()
  process.exit(result === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error("desktop-dev failed:", err.message)
  process.exit(1)
})
