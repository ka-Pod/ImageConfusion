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
      reject(new Error(`Vite failed to start within ${VITE_TIMEOUT_MS}ms`))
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
  const result = await Promise.race([vite.exited, electrobun.exited])

  // If one exits, kill the other
  vite.kill()
  electrobun.kill()
  process.exit(result === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error("desktop-dev failed:", err.message)
  process.exit(1)
})
