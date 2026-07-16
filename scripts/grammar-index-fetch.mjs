import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { access, mkdir, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { inspectGrammarIndex } from '../server/grammar-index.mjs'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function parseArgs(argv) {
  const options = { lock: path.join(projectRoot, 'grammar-index.release.json'), target: path.join(projectRoot, '.cache/grammar/index.sqlite'), replaceIncompatible: false }
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--lock') options.lock = path.resolve(argv[++index])
    else if (argv[index] === '--target') options.target = path.resolve(argv[++index])
    else if (argv[index] === '--replace-incompatible') options.replaceIncompatible = true
    else throw new Error(`Unknown argument: ${argv[index]}`)
  }
  return options
}

async function download(url, destination, expectedHash) {
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok || !response.body) throw new Error(`Download failed with HTTP ${response.status}: ${url}`)
  const digest = createHash('sha256')
  await pipeline(Readable.fromWeb(response.body), async function* (source) { for await (const chunk of source) { digest.update(chunk); yield chunk } }, createWriteStream(destination, { flags: 'wx' }))
  const actual = digest.digest('hex')
  if (actual !== expectedHash) throw new Error(`SHA256 mismatch for ${url}: expected ${expectedHash}, received ${actual}`)
}

async function digestFile(filePath) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) digest.update(chunk)
  return digest.digest('hex')
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const lock = JSON.parse(await readFile(options.lock, 'utf8'))
  if (lock.lockVersion !== 1 || !lock.asset?.url || !/^[a-f0-9]{64}$/.test(lock.asset.sha256 || '') || !lock.manifest?.url || !/^[a-f0-9]{64}$/.test(lock.manifest.sha256 || '')) throw new Error('The committed grammar index release lock is incomplete or invalid')
  try {
    await access(options.target)
    const existing = await inspectGrammarIndex(options.target)
    if (!existing.compatible && !options.replaceIncompatible) throw new Error('The existing index is incompatible; pass --replace-incompatible to replace it explicitly')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(path.dirname(options.target), { recursive: true })
  const suffix = randomUUID()
  const compressedTemp = `${options.target}.${suffix}.gz.tmp`
  const manifestTemp = `${options.target}.${suffix}.manifest.tmp`
  const databaseTemp = `${options.target}.${suffix}.tmp`
  try {
    await Promise.all([download(lock.asset.url, compressedTemp, lock.asset.sha256), download(lock.manifest.url, manifestTemp, lock.manifest.sha256)])
    const manifest = JSON.parse(await readFile(manifestTemp, 'utf8'))
    if (manifest.asset?.name !== lock.asset.name || manifest.asset?.sha256 !== lock.asset.sha256) throw new Error('Release manifest and lock describe different assets')
    await pipeline(createReadStream(compressedTemp), createGunzip(), createWriteStream(databaseTemp, { flags: 'wx' }))
    const databaseHash = await digestFile(databaseTemp)
    if (databaseHash !== manifest.asset.uncompressedSha256) throw new Error(`Uncompressed database SHA256 mismatch: expected ${manifest.asset.uncompressedSha256}, received ${databaseHash}`)
    const installed = await inspectGrammarIndex(databaseTemp)
    if (!installed.compatible) throw new Error(installed.reasonEn)
    if (installed.metadata.corpusSnapshot !== manifest.corpus.snapshot) throw new Error('Database corpus snapshot does not match the release manifest')
    await rename(databaseTemp, options.target)
    console.log(JSON.stringify({ installed: options.target, asset: lock.asset.name, corpusSnapshot: installed.metadata.corpusSnapshot, totals: installed.totals }, null, 2))
  } finally {
    await Promise.all([rm(compressedTemp, { force: true }), rm(manifestTemp, { force: true }), rm(databaseTemp, { force: true })])
  }
}

main().catch((error) => {
  console.error(error.stack || error.message)
  process.exitCode = 1
})
