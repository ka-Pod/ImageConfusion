/**
 * Electrobun CLI download helper
 *
 * Run this on a network that has GitHub access.
 * Downloads the CLI binary to the expected location.
 */

const VERSION = "1.18.1"
const PLATFORM = "win"
const ARCH = "x64"
const TARBALL_NAME = `electrobun-cli-${PLATFORM}-${ARCH}.tar.gz`
const URL = `https://github.com/blackboardsh/electrobun/releases/download/v${VERSION}/${TARBALL_NAME}`

const CACHE_DIR = "node_modules/electrobun/.cache"
const BIN_DIR = "node_modules/electrobun/bin"

async function main() {
  console.log(`Downloading Electrobun CLI v${VERSION} for ${PLATFORM}-${ARCH}...`)
  console.log(`URL: ${URL}`)

  // Ensure directories exist
  const fs = await import("fs")
  const path = await import("path")
  const cacheDir = path.resolve(CACHE_DIR)
  const binDir = path.resolve(BIN_DIR)
  fs.mkdirSync(cacheDir, { recursive: true })
  fs.mkdirSync(binDir, { recursive: true })

  // Download tarball
  const tarballPath = path.join(cacheDir, TARBALL_NAME)
  console.log(`Downloading to ${tarballPath}...`)

  const resp = await fetch(URL)
  if (!resp.ok) {
    throw new Error(`Download failed: HTTP ${resp.status} ${resp.statusText}`)
  }

  const buffer = await resp.arrayBuffer()
  const { writeFileSync } = fs
  writeFileSync(tarballPath, Buffer.from(buffer))
  console.log("Downloaded successfully.")

  // Extract tarball (use Windows built-in tar)
  const { execSync } = await import("child_process")
  execSync(`tar -xzf "${tarballPath}"`, { cwd: cacheDir, stdio: "inherit" })

  // Clean up
  fs.unlinkSync(tarballPath)

  // Copy to bin directory
  const cliExe = path.join(cacheDir, "electrobun.exe")
  if (!fs.existsSync(cliExe)) {
    throw new Error("CLI binary not found after extraction")
  }

  const binExe = path.join(binDir, "electrobun.exe")
  fs.copyFileSync(cliExe, binExe)
  console.log(`CLI installed: ${binExe}`)
  console.log("Done! You can now run `bun run desktop`.")
}

main().catch((err) => {
  console.error("Failed to install Electrobun CLI:", err.message)
  console.log(`\nManual download:\n  ${URL}\n\nExtract to: ${CACHE_DIR}/`)
  process.exit(1)
})
