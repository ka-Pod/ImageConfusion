# 资源监控使用说明

## 启动

```bash
# 终端 1：启动服务
bun run dev

# 终端 2：运行监控
bun run scripts/monitor.ts
```

## 监控脚本

保存为 `scripts/monitor.ts`：

```typescript
import { spawn } from 'node:child_process'

const INTERVAL = 1000 // 每秒采样
const PID = process.argv[2] // 可选：指定进程 PID

async function getMemoryUsage(): Promise<{ rss: number; heap: number } | null> {
  if (process.platform === 'win32') {
    try {
      const cmd = `tasklist /FI "PID eq ${PID}" /FO CSV /NH`
      const buf = await new Promise<Buffer>((resolve) => {
        const child = spawn('cmd', ['/c', cmd], { stdio: ['ignore', 'pipe', 'pipe'] })
        let out = Buffer.alloc(0)
        child.stdout.on('data', (d: Buffer) => { out = Buffer.concat([out, d]) })
        child.on('close', () => resolve(out))
      })
      const line = buf.toString().trim()
      if (!line) return null
      const parts = line.split(',')
      const memStr = parts[4]?.replace(/["',\s]/g, '')
      const memMB = parseInt(memStr, 10) / 1024
      return { rss: memMB, heap: memMB }
    } catch { return null }
  }
  return null
}

async function findServerPid(): Promise<number | null> {
  try {
    const buf = await new Promise<Buffer>((resolve) => {
      const child = spawn('cmd', ['/c', 'netstat -ano | findstr :3000'], { stdio: ['ignore', 'pipe', 'pipe'] })
      let out = Buffer.alloc(0)
      child.stdout.on('data', (d: Buffer) => { out = Buffer.concat([out, d]) })
      child.on('close', () => resolve(out))
    })
    const lines = buf.toString().trim().split('\n')
    for (const line of lines) {
      if (line.includes('LISTENING')) {
        const parts = line.trim().split(/\s+/)
        return parseInt(parts[3], 10)
      }
    }
    return null
  } catch { return null }
}

async function main() {
  let pid = PID ? parseInt(PID, 10) : null
  if (!pid) pid = await findServerPid()
  if (!pid) { console.error('Server not running. Start with: bun run dev'); process.exit(1) }

  console.log(`Monitoring PID ${pid} — flip pages now\n`)
  console.log('time\tRSS(MB)\tΔ(MB)')
  let prev = 0
  setInterval(async () => {
    const usage = await getMemoryUsage()
    if (!usage) return
    const delta = prev ? (usage.rss - prev).toFixed(1) : '-'
    console.log(`${new Date().toISOString().slice(11,19)}\t${usage.rss.toFixed(1)}\t${delta}`)
    prev = usage.rss
  }, INTERVAL)
}

main()
```

## 操作步骤

1. 开终端 1：`bun run dev`
2. 开终端 2：`bun run scripts/monitor.ts`（会拿到监控数据）
3. 浏览器打开漫画，快速翻 30 页
4. 观察 RSS 列：正常应该在 **几十 MB 波动**，不会持续增长
5. 如果 RSS 每多翻一页就 **涨几 MB 不掉** → 泄漏

## 预期结果

| 状态 | RSS 变化 |
|------|---------|
| 正常 | 启动 ~60MB，翻页时短暂升到 ~100MB，翻完回到 ~60MB |
| 泄漏 | 翻页后 RSS 不回落，每翻 10 页涨 ~20MB |
