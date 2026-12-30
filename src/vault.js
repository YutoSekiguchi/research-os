import config from './config.js'
let db
function open() {
  return (db ??= new Promise((ok, no) => {
    const req = indexedDB.open(config.name + '-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('data')
    req.onsuccess = () => ok(req.result)
    req.onerror = () => no(req.error)
  }))
}
// Keep large documents outside the header. Small saves retain the original
// format. All parts and the revision guard share one IndexedDB transaction.
// Binary chunks also work in WebKit contexts that cannot persist Blob values.
const chunk = 8 * 1048576
export function storageValue(entry, limit = chunk) {
  const values = []
  const split = (item, n) => {
    const start = values.length
    for (let i = 0; i < n; i += limit) values.push(item.slice(i, i + limit))
    return { start, length: values.length - start, size: n }
  }
  if (entry?.cipher?.byteLength > limit) {
    const cipher = split(entry.cipher, entry.cipher.byteLength)
    return { header: { ...entry, cipher, parts: values.length }, values }
  }
  if (!entry?.data?.library) return { header: entry, values }
  let total = 0
  for (const r of entry.data.library) for (const v of r.versions) total += v.body?.length || 0
  if (total <= limit) return { header: entry, values }
  const library = entry.data.library.map((r) => ({
    ...r,
    versions: r.versions.map((v) => (v.body ? { ...v, body: split(v.body, v.body.length) } : v)),
  }))
  return { header: { ...entry, data: { ...entry.data, library }, parts: values.length }, values }
}
export async function fromStorage(row, values = []) {
  if (!row?.parts) {
    // Existing IndexedDB stores can still contain file blobs.
    if (row?.data?.library) {
      for (const r of row.data.library)
        for (const v of r.versions) if (v.body instanceof Blob) v.body = await v.body.text()
    }
    return row
  }
  const { parts, ...entry } = row
  const incomplete = () => Error('保存した資料の一部を読み込めません。バックアップを確認してください。')
  if (parts !== values.length) throw incomplete()
  let index = 0
  function join(info, binary = false) {
    if (
      !info ||
      !Number.isSafeInteger(info.start) ||
      info.start !== index ||
      !Number.isSafeInteger(info.length) ||
      info.length <= 0 ||
      index + info.length > parts
    )
      throw incomplete()
    const section = values.slice(index, index + info.length)
    let bytes = 0
    for (const piece of section) {
      if (binary ? !(piece instanceof ArrayBuffer) : typeof piece !== 'string') throw incomplete()
      bytes += binary ? piece.byteLength : piece.length
    }
    if (bytes !== info.size) throw incomplete()
    index += info.length
    if (!binary) return section.join('')
    const merged = new Uint8Array(bytes)
    let at = 0
    for (const piece of section) {
      merged.set(new Uint8Array(piece), at)
      at += piece.byteLength
    }
    return merged.buffer
  }
  if (entry.cipher) entry.cipher = join(entry.cipher, true)
  else
    entry.data = {
      ...entry.data,
      library: entry.data.library.map((r) => ({
        ...r,
        versions: r.versions.map((v) => (v.body ? { ...v, body: join(v.body) } : v)),
      })),
    }
  if (index !== parts) throw incomplete()
  return entry
}
export async function readSlot(key) {
  const db = await open()
  return new Promise((ok, no) => {
    const tx = db.transaction('data'),
      s = tx.objectStore('data'),
      r = s.get(key)
    let header
    const values = []
    tx.oncomplete = () => ok(fromStorage(header, values))
    tx.onabort = () => no(tx.error || Error('保存データを開けませんでした。'))
    r.onsuccess = () => {
      header = r.result
      if (!header?.parts) return
      if (!Number.isSafeInteger(header.parts) || header.parts < 0 || header.parts > 100000) {
        no(Error('保存データの形式を確認してください。'))
        tx.abort()
        return
      }
      for (let i = 0; i < header.parts; i++) {
        const req = s.get([key, i])
        req.onsuccess = () => {
          values[i] = req.result
        }
      }
    }
  })
}
export async function writeSlot(key, value, expected) {
  const { header, values } = storageValue(value)
  const db = await open()
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite')
    const s = tx.objectStore('data')
    const r = s.get(key)
    tx.oncomplete = () => {
      try {
        localStorage.setItem(config.name + ':revision:' + key, value?.id || 'deleted')
      } catch {}
      ok()
    }
    tx.onabort = () => no(tx.error || Error('保存が中断されました。保存容量を確認してください。'))
    r.onsuccess = () => {
      if ((r.result?.id || '') !== expected) {
        no(Error('別のタブで更新されています。バックアップを保存してから再読み込みしてください。'))
        tx.abort()
        return
      }
      try {
        const prior = r.result?.parts || 0
        if (!Number.isSafeInteger(prior) || prior < 0 || prior > 100000)
          throw Error('保存データの形式を確認してください。')
        for (let i = 0; i < values.length; i++) s.put(values[i], [key, i])
        for (let i = values.length; i < prior; i++) s.delete([key, i])
        if (header) s.put(header, key)
        else s.delete(key)
      } catch (err) {
        no(err)
        tx.abort()
      }
    }
  })
}

const random = (n) => crypto.getRandomValues(new Uint8Array(n))
export async function derive(pass, salt = random(16)) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, [
    'deriveKey',
  ])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, hash: 'SHA-256', iterations: 600000 },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { key, salt }
}
export async function pack(data, secret) {
  const id = crypto.randomUUID()
  if (!secret) return { id, data }
  const iv = random(12)
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    secret.key,
    new TextEncoder().encode(JSON.stringify(data)),
  )
  return { id, iv, salt: secret.salt, cipher }
}
export async function unlock(entry, pass) {
  if (!entry?.cipher) return { data: entry?.data, secret: null }
  const secret = await derive(pass, entry.salt)
  const cipher = entry.cipher instanceof Blob ? await entry.cipher.arrayBuffer() : entry.cipher
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entry.iv }, secret.key, cipher)
  return { data: JSON.parse(new TextDecoder().decode(raw)), secret }
}

// Backups reuse the same authenticated encryption as the local store. The password
// for an export is chosen separately and is never written into the file.
const signature = new TextEncoder().encode('RESEARCH-COPY-1\n')
const max = 432 * 1024 * 1024
export async function protectedFile(record, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 8)
    throw Error('8文字以上のパスフレーズが必要です。')
  const secret = await derive(passphrase)
  const value = await pack(record, secret)
  if (value.cipher.byteLength > max)
    throw Error('バックアップが432 MBを超えています。不要な資料を整理してください。')
  return new Blob([signature, value.salt, value.iv, value.cipher], { type: 'application/octet-stream' })
}
export async function openProtected(file, passphrase) {
  const offset = signature.length
  if (file.size < offset + 44 || file.size > max + offset + 28)
    throw Error('このバックアップのサイズ・形式を確認してください。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!signature.every((v, i) => bytes[i] === v))
    throw Error('対応していないファイルです。アプリから書き出した .vault を選択してください。')
  const salt = bytes.slice(offset, offset + 16),
    iv = bytes.slice(offset + 16, offset + 28)
  try {
    const value = await unlock({ salt, iv, cipher: bytes.subarray(offset + 28) }, passphrase)
    return value.data
  } catch {
    throw Error('開けませんでした。保存時のパスフレーズとファイルを確認してください。')
  }
}
