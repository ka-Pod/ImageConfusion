# Gallery Page Decrypt Optimization — Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development to implement this plan.

**Goal:** Refactor gallery page decryption to move orchestration from storage layer to route layer, merge redundant sharp pipelines, prevent OOM from unbounded concurrent decrypts.

**Architecture:** `gallery-storage.ts` becomes pure data access (read ZIP, decrypt pixels, read/write cache). `gallery-routes.ts` owns the full request flow: cache check → dedup concurrent requests → decrypt → return → background cache write → background prefetch (max 2 concurrent).

**Tech Stack:** TypeScript + Hono + sharp + Bun

---

### Task 1: gallery-storage.ts — pure data functions

**Files:**
- Modify: `server/src/gallery/gallery-storage.ts`
- Modify: `server/src/gallery/gallery-storage.test.ts`

**Changes:**
- Delete exports: `getOrCreatePage`, `prefetchPages`, `getComicTotalPages`
- Add exports: `readZipPage(id, page)`, `decryptToJpeg(buffer)`, `readCache(id, page)`, `writeCache(id, page, buffer)`, `countZipPages(id)`
- Promote existing internal `readZipPage` to exported
- Merge sharp pipeline in `decryptToJpeg` (use `resolveWithObject: true`)
- `countZipPages` with 60s TTL in-memory cache

- [ ] **Step 1: Write the failing tests**

Add to `gallery-storage.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { readZipPage, decryptToJpeg, readCache, writeCache, countZipPages } from './gallery-storage'

describe('gallery-storage refactored functions', () => {
  it('readZipPage returns null for non-existent comic', async () => {
    const result = await readZipPage('nonexistent', 0)
    expect(result).toBeNull()
  })

  it('decryptToJpeg returns a Buffer', async () => {
    // Create a tiny test image
    const testBuffer = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 255, g: 0, b: 0 } } })
      .png()
      .toBuffer()
    const result = await decryptToJpeg(testBuffer)
    expect(result).toBeInstanceOf(Buffer)
    expect(result.length).toBeGreaterThan(0)
  })

  it('readCache returns null for uncached page', async () => {
    const result = await readCache('test-id', 999)
    expect(result).toBeNull()
  })
})
```

Need `import sharp from 'sharp'` at the top.

Run: `bun test server/src/gallery/gallery-storage.test.ts`
Expected: FAIL (functions not defined yet)

- [ ] **Step 2: Implement the refactored storage functions**

In `gallery-storage.ts`:

```typescript
// Export existing internal function
export async function readZipPage(id: string, pageIndex: number): Promise<Buffer | null> {
  const dir = join(STORAGE_DIR(), id)
  const zipPath = join(dir, 'encrypted.zip')
  if (!existsSync(zipPath)) return null
  const base = pageBaseName(pageIndex)
  for (const ext of PAGE_EXTENSIONS) {
    const pageBuffer = await extractZipEntry(zipPath, `${base}.${ext}`)
    if (pageBuffer) return pageBuffer
  }
  return null
}

// New decrypt function with merged pipeline
export async function decryptToJpeg(buffer: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const decrypted = decryptPixels({
    data: new Uint8Array(data),
    width: info.width,
    height: info.height,
    channels: 4,
  })

  return sharp(Buffer.from(decrypted), {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .jpeg({ quality: 95 })
    .toBuffer()
}

// Cache read
export async function readCache(id: string, page: number): Promise<Buffer | null> {
  const cachedPath = resolve(TMP_DIR(), 'previews', id, `${pageBaseName(page)}.jpg`)
  if (!existsSync(cachedPath)) return null
  return readFile(cachedPath)
}

// Cache write
export async function writeCache(id: string, page: number, buffer: Buffer): Promise<void> {
  const previewDir = resolve(TMP_DIR(), 'previews', id)
  await mkdir(previewDir, { recursive: true })
  await writeFile(join(previewDir, `${pageBaseName(page)}.jpg`), buffer)
}

// TTL-cached page count
const totalPagesCache = new Map<string, { count: number; ts: number }>()
const TTL = 60_000

export async function countZipPages(id: string): Promise<number> {
  const cached = totalPagesCache.get(id)
  if (cached && Date.now() - cached.ts < TTL) return cached.count

  const dir = join(STORAGE_DIR(), id)
  const zipPath = join(dir, 'encrypted.zip')
  if (!existsSync(zipPath)) return 0
  const count = await countPagesInZip(zipPath)
  totalPagesCache.set(id, { count, ts: Date.now() })
  return count
}

// Rename internal countPages to countPagesInZip to avoid name conflict
```

Also delete: `getOrCreatePage`, `prefetchPages`, `getComicTotalPages` functions and their exports.

- [ ] **Step 3: Also merge sharp pipeline in `generateCover`, `decryptComic`, `save-from-batch`**

In `generateCover` (line ~62):
```typescript
async function generateCover(zipPath: string, coverIndex: number, dir: string): Promise<void> {
  const coverBuffer = await readZipPage(zipPath, coverIndex)
  if (!coverBuffer) return
  const { data, info } = await sharp(coverBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const decrypted = decryptPixels({ data: new Uint8Array(data), width: info.width, height: info.height, channels: 4 })
  const jpeg = await sharp(Buffer.from(decrypted), { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize(250)
    .jpeg({ quality: 70 })
    .toBuffer()
  await writeFile(join(dir, 'cover.jpg'), jpeg)
}
```

In `decryptComic` (line ~174):
```typescript
const { data, info } = await sharp(file.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const decrypted = decryptPixels({ data: new Uint8Array(data), width: info.width, height: info.height, channels: 4 })
const jpeg = await sharp(Buffer.from(decrypted), { raw: { width: info.width, height: info.height, channels: 4 } })
  .jpeg({ quality: 95 })
  .toBuffer()
```

In `save-from-batch` in `gallery-routes.ts` (line ~115):
```typescript
const { data, info } = await sharp(images[i].buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const w = info.width || 0
const h = info.height || 0
const decrypted = decryptPixels({ data: new Uint8Array(data), width: w, height: h, channels: 4 })
const reEncrypted = encryptPixels({ data: decrypted, width: w, height: h, channels: 4 })
const png = await sharp(Buffer.from(reEncrypted), { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
```

- [ ] **Step 4: Update imports in gallery-storage.ts**

Remove unused imports. Keep: `mkdir, readdir, readFile, writeFile, rm, rename` from `fs/promises`, `existsSync` from `fs`, `join, resolve` from `path`, `randomUUID` from `crypto`, `sharp`, `unzipper`, `decryptPixels`, `extractZipAll`, `extractZipEntry`, `STORAGE_DIR`, `TMP_DIR`.

- [ ] **Step 5: Update gallery-storage.test.ts**

Remove tests for deleted functions. Add tests for new functions. Fix any imports.

Run: `bun test server/src/gallery/gallery-storage.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/src/gallery/gallery-storage.ts server/src/gallery/gallery-storage.test.ts
git commit -m "refactor(server): extract pure data functions from gallery-storage"
```

---

### Task 2: gallery-routes.ts — route orchestration

**Files:**
- Modify: `server/src/gallery/gallery-routes.ts`
- Modify: `server/src/gallery/gallery-routes.test.ts`

- [ ] **Step 1: Write failing tests for the route handler**

Add to `gallery-routes.test.ts`:

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'bun:test'

describe('GET /:id/page/:n refactored', () => {
  it('returns 400 for invalid page number', async () => {
    const res = await app.request('/api/gallery/test-id/page/abc')
    expect(res.status).toBe(400)
  })

  it('returns 404 for non-existent comic', async () => {
    const res = await app.request('/api/gallery/nonexistent/page/0')
    expect(res.status).toBe(404)
  })
})
```

Run: `bun test server/src/gallery/gallery-routes.test.ts`
Expected: FAIL or appropriate existing test behavior

- [ ] **Step 2: Rewrite the page route handler**

Replace the `/:id/page/:n` handler in `gallery-routes.ts`:

```typescript
import { log } from '../logger'

// Route-level state
const pendingDecrypts = new Map<string, Promise<Buffer | null>>()
const activePrefetches = new Map<string, Promise<void>>()

api.get('/:id/page/:n', async (c: Context) => {
  const id = c.req.param('id') || ''
  const n = parseInt(c.req.param('n') || '', 10)
  if (Number.isNaN(n) || n < 0) return c.json({ error: 'Invalid page' }, 400)

  // 1. Check disk cache
  const cached = await storage.readCache(id, n)
  if (cached) {
    queueMicrotask(() => prefetchAdjacent(id, n))
    return c.body(new Uint8Array(cached), 200, { 'Content-Type': 'image/jpeg' })
  }

  // 2. Check if someone else is already decrypting this page
  const key = `${id}:${n}`
  if (pendingDecrypts.has(key)) {
    const jpeg = await pendingDecrypts.get(key)!
    if (!jpeg) return c.notFound()
    return c.body(new Uint8Array(jpeg), 200, { 'Content-Type': 'image/jpeg' })
  }

  // 3. Start decrypting (others will wait for this promise)
  const promise = decryptAndReturn(id, n)
  pendingDecrypts.set(key, promise)
  promise.finally(() => pendingDecrypts.delete(key))

  const jpeg = await promise
  if (!jpeg) return c.notFound()

  // 4. Background prefetch after response is ready
  queueMicrotask(() => prefetchAdjacent(id, n))

  return c.body(new Uint8Array(jpeg), 200, { 'Content-Type': 'image/jpeg' })
})

// Decrypt → return buffer immediately → background cache write
async function decryptAndReturn(id: string, page: number): Promise<Buffer | null> {
  let raw: Buffer | null
  let jpeg: Buffer
  try {
    raw = await storage.readZipPage(id, page)
    if (!raw) return null
    jpeg = await storage.decryptToJpeg(raw)
  } catch (e) {
    log('ERROR', `page decrypt failed: ${e}`)
    return null
  }

  // Background cache write — failure doesn't affect user
  queueMicrotask(async () => {
    try {
      await storage.writeCache(id, page, jpeg)
    } catch (e) {
      log('WARN', `cache write failed: ${e}`)
    }
  })

  return jpeg
}

// Prefetch with dedup + max 2 concurrent
const PREFETCH_MAX = 2

async function prefetchAdjacent(id: string, page: number) {
  const total = await storage.countZipPages(id)
  const targets = [page - 1, page + 1].filter(i => i >= 0 && i < total)
  const running: Promise<void>[] = []

  for (const target of targets) {
    const key = `${id}:${target}`
    if (activePrefetches.has(key)) {
      running.push(activePrefetches.get(key)!)
      continue
    }
    const p = doPrefetch(id, target)
    activePrefetches.set(key, p)
    p.finally(() => activePrefetches.delete(key))
    running.push(p)
    if (running.length >= PREFETCH_MAX) break
  }

  await Promise.allSettled(running)
}

async function doPrefetch(id: string, target: number) {
  try {
    const cached = await storage.readCache(id, target)
    if (cached) return
    const raw = await storage.readZipPage(id, target)
    if (!raw) return
    const jpeg = await storage.decryptToJpeg(raw)
    await storage.writeCache(id, target, jpeg)
  } catch {
    // prefetch failures are silent — no log spam
  }
}
```

Also update the `POST /:id/decrypt` handler if it calls any deleted functions.

- [ ] **Step 3: Remove old `save-from-batch` triple pipeline (already part of Task 1 Step 3)**

Already covered in Task 1 — just verify.

- [ ] **Step 4: Run tests**

```bash
bun test server/src/gallery/gallery-routes.test.ts
bun test
```
Expected: All pass, no regression

- [ ] **Step 5: Commit**

```bash
git add server/src/gallery/gallery-routes.ts server/src/gallery/gallery-routes.test.ts
git commit -m "refactor(server): route-level page decrypt orchestration with dedup and prefetch limit"
```

---

## Verification

```bash
bun test                     # All server tests pass
cd client && bunx vitest run # Frontend tests unaffected
```

Manual: Open a comic, fast-flip 20 pages → no OOM. Open same page in 3 tabs simultaneously → only one decrypt.
