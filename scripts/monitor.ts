import { spawn } from 'node:child_process'

const INTERVAL = 1000 // 每秒采样

async function getMemoryUsage(pid: number): Promise<{ rss: number } | null> {
  try {
    const buf = await new Promise<Buffer>((resolve, reject) => {
      const child = spawn('cmd', ['/c', `tasklist /FI "PID eq ${pid}" /FO CSV /NH`], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let out = Buffer.alloc(0)
      child.stdout.on('data', (d: Buffer) => { out = Buffer.concat([out, d]) })
      child.on('error', reject)
      child.on('close', () => resolve(out))
    })
    const line = buf.toString().trim()
    if (!line) return null
    // CSV: "image.exe","1234","Console","1","7.852 KB","Running","..."
    const parts = line.split(',')
    const memStr = parts[4]?.replace(/["'\s]/g, '') || ''
    const kb = parseInt(memStr, 10)
    if (isNaN(kb)) return null
    return { rss: Math.round(kb / 1024) } // 转 MB
  } catch {
    return null
  }
}

async function findServerPids(): Promise<number[]> {
  const pids: number[] = []

  // 用 netstat 找在 0.0.0.0:3000 或 [::]:3000 上 LISTENING 的进程
  try {
    const buf = await new Promise<Buffer>((resolve) => {
      const child = spawn('cmd', ['/c', 'netstat -ano | findstr "LISTENING" | findstr ":3000"'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let out = Buffer.alloc(0)
      child.stdout.on('data', (d: Buffer) => { out = Buffer.concat([out, d]) })
      child.on('close', () => resolve(out))
    })
    for (const line of buf.toString().trim().split('\n')) {
      const parts = line.trim().split(/\s+/)
      const pid = parseInt(parts[parts.length - 1], 10) // PID 总是在最后一列
      if (!isNaN(pid) && !pids.includes(pid)) pids.push(pid)
    }
  } catch { /* ignore */ }

  return pids
}

async function main() {
  const argsPid = parseInt(process.argv[2] || '', 10)
  let pid = isNaN(argsPid) ? 0 : argsPid

  if (!pid) {
    const pids = await findServerPids()
    if (pids.length === 0) {
      console.error('Could not find server process automatically.')
      console.log()
      console.log('  Find the PID manually:')
      console.log('    1. Run: netstat -ano | findstr LISTENING | findstr :3000')
      console.log('    2. The last column is the PID')
      console.log('    3. Run: bun run scripts/monitor.ts <PID>')
      console.log()
      console.log('  Or check if the server is running:')
      console.log('    curl http://localhost:3000/api/gallery/list')
      process.exit(1)
    }
    pid = pids[0]
    if (pids.length > 1) {
      console.log(`Found ${pids.length} processes on port 3000, monitoring PID ${pid}`)
      console.log('If this is wrong, specify the PID: bun run scripts/monitor.ts <PID>')
    }
  }

  console.log(`\nMonitoring PID ${pid} — flip pages in the reader to test memory`)
  console.log('Press Ctrl+C to stop\n')
  console.log('  time     RSS(MB)   Δ(MB)')
  console.log('  ' + '-'.repeat(30))

  let prev = 0
  setInterval(async () => {
    const usage = await getMemoryUsage(pid)
    if (!usage) {
      console.log(`  ${new Date().toISOString().slice(11, 19)}   (process ${pid} not found)`)
      return
    }
    const delta = prev ? (usage.rss - prev).toFixed(1) : '  -'
    const arrow = prev && usage.rss > prev ? ' ↑' : prev && usage.rss < prev ? ' ↓' : '  '
    console.log(`  ${new Date().toISOString().slice(11, 19)}   ${String(usage.rss).padStart(6)} MB   ${delta > '0' ? '+' : ''}${delta}${arrow}`)
    prev = usage.rss
  }, INTERVAL)
}

main()
