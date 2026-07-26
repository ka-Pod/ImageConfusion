import { mkdir, readdir, readFile, writeFile, rm, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import unzipper from 'unzipper'
import { decryptPixels } from '../confuse'
import { extractZipAll, extractZipEntry } from '../batch'

const PAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const
const PAGE_NAME_RE = /^page_\d+\.(png|jpe?g|webp)$/i

function getStorageDir(): string {
  return process.env.IMAGE_CONFUSION_STORAGE_DIR || join(process.cwd(), 'storage')
}

export type ComicMeta = {
  name: string
  author: string
  source: string
  createdAt: string
  coverIndex: number
}

export type ComicEntry = ComicMeta & {
  id: string
  totalPages: number
  coverBase64?: string
}

async function ensureStorageDir(): Promise<void> {
  const dir = getStorageDir()
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true })
  }
}

export async function saveComic(zipBuffer: Buffer, meta: ComicMeta): Promise<string> {
  if (!zipBuffer || zipBuffer.length === 0) throw new Error('ZIP 数据为空')
  if (!meta.name.trim()) throw new Error('漫画名称不能为空')
  if (!meta.createdAt) throw new Error('创建时间不能为空')

  await ensureStorageDir()
  const id = randomUUID()
  const dir = join(getStorageDir(), id)
  await mkdir(dir, { recursive: true })

  const tmpPath = join(dir, 'encrypted.zip.tmp')
  const finalPath = join(dir, 'encrypted.zip')
  try {
    await writeFile(tmpPath, zipBuffer)
    await rename(tmpPath, finalPath)
    await generateCover(finalPath, meta.coverIndex, dir)
  } catch (err) {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
    throw err
  }
  return id
}

async function generateCover(zipPath: string, coverIndex: number, dir: string): Promise<void> {
  const coverBuffer = await readZipPageByPath(zipPath, coverIndex)
  if (!coverBuffer) return
  const { data, info } = await sharp(coverBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const decrypted = decryptPixels({ data: new Uint8Array(data), width: info.width, height: info.height, channels: 4 })
  const jpeg = await sharp(Buffer.from(decrypted), { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize(250)
    .jpeg({ quality: 70 })
    .toBuffer()
  await writeFile(join(dir, 'cover.jpg'), jpeg)
}

function pageBaseName(index: number): string {
  return `page_${String(index + 1).padStart(3, '0')}`
}

async function readZipPageByPath(zipPath: string, pageIndex: number): Promise<Buffer | null> {
  const base = pageBaseName(pageIndex)
  for (const ext of PAGE_EXTENSIONS) {
    const pageBuffer = await extractZipEntry(zipPath, `${base}.${ext}`)
    if (pageBuffer) return pageBuffer
  }
  return null
}

// Exported readZipPage constructs the zip path from the comic id
export async function readZipPage(id: string, pageIndex: number): Promise<Buffer | null> {
  const dir = join(getStorageDir(), id)
  const zipPath = join(dir, 'encrypted.zip')
  if (!existsSync(zipPath)) return null
  return readZipPageByPath(zipPath, pageIndex)
}

// Decrypt a page buffer to JPEG with merged sharp pipeline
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
  const cachedPath = resolve(process.cwd(), 'tmp', 'previews', id, `${pageBaseName(page)}.jpg`)
  if (!existsSync(cachedPath)) return null
  return readFile(cachedPath)
}

// Cache write
export async function writeCache(id: string, page: number, buffer: Buffer): Promise<void> {
  const previewDir = resolve(process.cwd(), 'tmp', 'previews', id)
  await mkdir(previewDir, { recursive: true })
  await writeFile(join(previewDir, `${pageBaseName(page)}.jpg`), buffer)
}

// TTL-cached page count
const totalPagesCache = new Map<string, { count: number; ts: number }>()
const TTL = 60_000

export async function countZipPages(id: string): Promise<number> {
  const cached = totalPagesCache.get(id)
  if (cached && Date.now() - cached.ts < TTL) return cached.count

  const dir = join(getStorageDir(), id)
  const zipPath = join(dir, 'encrypted.zip')
  if (!existsSync(zipPath)) return 0
  const count = await countPagesInZip(zipPath)
  totalPagesCache.set(id, { count, ts: Date.now() })
  return count
}

export async function deleteComic(id: string): Promise<boolean> {
  const dir = join(getStorageDir(), id)
  if (!existsSync(dir)) return false
  await rm(dir, { recursive: true, force: true })
  const previewDir = join(process.cwd(), 'tmp', 'previews', id)
  if (existsSync(previewDir)) {
    await rm(previewDir, { recursive: true, force: true })
  }
  totalPagesCache.delete(id)
  return true
}

async function countPagesInZip(zipPath: string): Promise<number> {
  try {
    const directory = await unzipper.Open.file(zipPath)
    return directory.files.filter(f =>
      f.type !== 'Directory' && PAGE_NAME_RE.test(f.path.split('/').pop() || '')
    ).length
  } catch {
    return 0
  }
}

export async function listComics(): Promise<ComicEntry[]> {
  await ensureStorageDir()
  const storageDir = getStorageDir()
  const entries = await readdir(storageDir)
  const comics: ComicEntry[] = []

  for (const entry of entries) {
    const dir = join(storageDir, entry)
    const zipPath = join(dir, 'encrypted.zip')
    const coverPath = join(dir, 'cover.jpg')
    if (!existsSync(zipPath)) continue
    try {
      const metaBuffer = await extractZipEntry(zipPath, 'metadata.json')
      if (!metaBuffer) continue
      const meta: ComicMeta = JSON.parse(metaBuffer.toString('utf-8'))

      let coverBase64 = ''
      if (existsSync(coverPath)) {
        coverBase64 = (await readFile(coverPath)).toString('base64')
      }

      const totalPages = await countPagesInZip(zipPath)
      comics.push({ id: entry, ...meta, totalPages, coverBase64 })
    } catch {
      continue
    }
  }

  comics.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  return comics
}

export async function getComic(id: string): Promise<ComicEntry | null> {
  const dir = join(getStorageDir(), id)
  const zipPath = join(dir, 'encrypted.zip')
  const coverPath = join(dir, 'cover.jpg')
  if (!existsSync(zipPath)) return null
  try {
    const metaBuffer = await extractZipEntry(zipPath, 'metadata.json')
    if (!metaBuffer) return null
    const meta: ComicMeta = JSON.parse(metaBuffer.toString('utf-8'))

    let coverBase64 = ''
    if (existsSync(coverPath)) {
      coverBase64 = (await readFile(coverPath)).toString('base64')
    }

    const totalPages = await countPagesInZip(zipPath)
    return { id, ...meta, totalPages, coverBase64 }
  } catch {
    return null
  }
}

export async function decryptComic(id: string): Promise<{ sessionId: string; totalPages: number } | null> {
  const zipPath = join(getStorageDir(), id, 'encrypted.zip')
  if (!existsSync(zipPath)) return null

  try {
    const files = await extractZipAll(await readFile(zipPath))
    const imageFiles = files.filter(f => PAGE_NAME_RE.test(f.name))
    const sessionId = randomUUID()
    const tmpDir = join(process.cwd(), 'tmp', `gallery-${sessionId}`)
    await mkdir(tmpDir, { recursive: true })

    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i]
      const { data, info } = await sharp(file.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const decrypted = decryptPixels({ data: new Uint8Array(data), width: info.width, height: info.height, channels: 4 })
      const jpeg = await sharp(Buffer.from(decrypted), { raw: { width: info.width, height: info.height, channels: 4 } })
        .jpeg({ quality: 95 })
        .toBuffer()
      await writeFile(join(tmpDir, `${pageBaseName(i)}.jpg`), jpeg)
    }

    return { sessionId, totalPages: imageFiles.length }
  } catch {
    return null
  }
}

export function getDecryptedPage(sessionId: string, page: number): string {
  return join(process.cwd(), 'tmp', `gallery-${sessionId}`, `page_${String(page + 1).padStart(3, '0')}.jpg`)
}

export async function cleanupDecryptSession(sessionId: string): Promise<void> {
  const dir = join(process.cwd(), 'tmp', `gallery-${sessionId}`)
  if (existsSync(dir)) {
    await rm(dir, { recursive: true, force: true })
  }
}
