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
export async function readSlot(key) {
  const db = await open()
  return new Promise((ok, no) => {
    const r = db.transaction('data').objectStore('data').get(key)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
}
export async function writeSlot(key, value, expected) {
  const db = await open()
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite')
    const s = tx.objectStore('data')
    const r = s.get(key)
    tx.oncomplete = () => ok()
    tx.onerror = () => no(tx.error)
    tx.onabort = () => no(Error('保存が中断されました。'))
    r.onsuccess = () => {
      if ((r.result?.id || '') !== expected) {
        no(Error('別のタブで更新されています。バックアップを保存してから再読み込みしてください。'))
        tx.abort()
        return
      }
      if (value) s.put(value, key)
      else s.delete(key)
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
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entry.iv }, secret.key, entry.cipher)
  return { data: JSON.parse(new TextDecoder().decode(raw)), secret }
}
