# Gallery Page Decryption — 路由边界重构

Date: 2026-07-26

**目标：** 翻页解密路径从"存储层包办"改为"路由层编排、存储层纯数据操作"，合并重复 sharp pipeline，解决 OOM 问题。

---

## 设计原则

1. **同一页同时多人访问，只解密一次**——内存中记"第 N 页正在解密中"，后续请求直接等结果
2. **预取不抢主线程**——最多 2 个并发预取，主请求优先
3. **日志不刷屏**——预取命中/未命中不加日志
4. **解密失败不写缓存**——`writeCache` 只在成功路径调用

---

## gallery-storage.ts — 纯数据操作

### 新增导出函数

| 函数 | 职责 | 备注 |
|------|------|------|
| `readZipPage(id, page) → Buffer \| null` | 从 ZIP 读加密原始数据 | 原内部函数，提升为导出 |
| `decryptToJpeg(buffer) → Buffer` | 加密 Buffer → JPEG Buffer | 合并 sharp pipeline |
| `readCache(id, page) → Buffer \| null` | 读已缓存解密页 | 纯文件读 |
| `writeCache(id, page, buffer) → void` | 写解密页到磁盘缓存 | 仅在成功路径调用 |
| `countZipPages(id) → number` | 总页数 | 60s TTL 内存缓存 |

### 删除导出函数

`getOrCreatePage`、`prefetchPages`、`getComicTotalPages`——逻辑全部上提到路由层。

### decryptToJpeg 内部——合并 sharp pipeline

```typescript
export async function decryptToJpeg(buffer: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const decrypted = decryptPixels({
    data: new Uint8Array(data), width: info.width, height: info.height, channels: 4,
  })

  return sharp(Buffer.from(decrypted), {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .jpeg({ quality: 95 })
    .toBuffer()
}
```

### 同样合并 `generateCover`、`decryptComic`、`save-from-batch` 路径

---

## gallery-routes.ts — 路由编排

### 同一页同时请求只解密一次

```typescript
const pendingDecrypts = new Map<string, Promise<Buffer | null>>()

api.get('/:id/page/:n', async (c) => {
  const id = c.req.param('id') || ''
  const n = parseInt(c.req.param('n') || '', 10)
  if (Number.isNaN(n) || n < 0) return c.json({ error: 'Invalid page' }, 400)

  // 1. 读缓存
  const cached = await storage.readCache(id, n)
  if (cached) return c.body(new Uint8Array(cached), 200, { 'Content-Type': 'image/jpeg' })

  // 2. 缓存未命中 → 检查是否正在解密中
  const key = `${id}:${n}`
  if (pendingDecrypts.has(key)) {
    const jpeg = await pendingDecrypts.get(key)!
    if (!jpeg) return c.notFound()
    return c.body(new Uint8Array(jpeg), 200, { 'Content-Type': 'image/jpeg' })
  }

  // 3. 开始解密（其他人等这个 Promise）
  const promise = decryptAndServe(id, n)
  pendingDecrypts.set(key, promise)
  promise.finally(() => pendingDecrypts.delete(key))

  const jpeg = await promise
  if (!jpeg) return c.notFound()

  // 4. 后台预取（主请求返回后悄悄干）
  queueMicrotask(() => prefetchAdjacent(id, n))

  return c.body(new Uint8Array(jpeg), 200, { 'Content-Type': 'image/jpeg' })
})

// 解密 → 先返回，后台写缓存
async function decryptAndServe(id: string, page: number): Promise<Buffer | null> {
  let raw, jpeg
  try {
    raw = await storage.readZipPage(id, page)
    if (!raw) return null
    jpeg = await storage.decryptToJpeg(raw)
  } catch (e) {
    log('ERROR', `page decrypt failed: ${e}`)
    return null
  }

  // 后台写缓存，失败不影响当前请求
  queueMicrotask(async () => {
    try {
      await storage.writeCache(id, page, jpeg)
    } catch (e) {
      log('WARN', `cache write failed (will retry on next visit): ${e}`)
    }
  })

  return jpeg
}
```

### 预取限流 2 个并发

```typescript
const activePrefetches = new Map<string, Promise<void>>()
const totalPagesCache = new Map<string, { count: number; ts: number }>()
const TTL = 60_000
const MAX_PREFETCH = 2

async function prefetchAdjacent(id: string, page: number) {
  let total = totalPagesCache.get(id)
  if (!total || Date.now() - total.ts > TTL) {
    const count = await storage.countZipPages(id)
    total = { count, ts: Date.now() }
    totalPagesCache.set(id, total)
  }

  const targets = [page - 1, page + 1].filter(i => i >= 0 && i < total.count)
  const running: Promise<void>[] = []

  for (const target of targets) {
    const key = `${id}:${target}`
    if (activePrefetches.has(key)) {
      running.push(activePrefetches.get(key)!)
      continue
    }
    // 不检查缓存状态 —— readCache 内部会判断
    const p = (async () => {
      const cached = await storage.readCache(id, target)
      if (cached) return
      const raw = await storage.readZipPage(id, target)
      if (!raw) return
      const jpeg = await storage.decryptToJpeg(raw)
      await storage.writeCache(id, target, jpeg)
    })()
    activePrefetches.set(key, p)
    p.finally(() => activePrefetches.delete(key))
    running.push(p)

    if (running.length >= MAX_PREFETCH) break  // 一次最多预取 2 页
  }

  await Promise.allSettled(running)  // 不记日志，不刷屏
}
```

---

## 文件修改清单

| 文件 | 改什么 |
|------|--------|
| `server/src/gallery/gallery-storage.ts` | 删 3 个导出函数；加 5 个导出函数；合并 sharp pipeline |
| `server/src/gallery/gallery-routes.ts` | 路由 handler 重写；加 pendingDecrypts 去重；加限流预取；加页数 TTL |
| `server/src/gallery/gallery-storage.test.ts` | 更新函数调用签名 |

---

## 验证

```bash
bun test                     # 服务端测试通过
cd client && bunx vitest run # 前端不受影响
```

手动验证：三开浏览器同时打开第 5 页 → 只解密一次；快速连翻 20 页 → 不卡顿、不 OOM。
