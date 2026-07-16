import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { readMetadata } from '../server/grammar-index.mjs'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function arg(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : fallback
}

async function digestFile(filePath) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) digest.update(chunk)
  return digest.digest('hex')
}

async function main() {
  const indexPath = path.resolve(arg('--index', path.join(projectRoot, '.cache/grammar/index.sqlite')))
  const outputDirectory = path.resolve(arg('--output', path.join(projectRoot, 'release-assets')))
  const database = new DatabaseSync(indexPath, { readOnly: true })
  const metadata = readMetadata(database)
  const coverageRows = database.prepare('SELECT status, count(*) AS count FROM page GROUP BY status ORDER BY status').all()
  const totals = database.prepare('SELECT count(*) AS pages, coalesce(sum(block_count), 0) AS blocks, coalesce(sum(analysis_count), 0) AS analyses FROM page').get()
  database.close()
  if (metadata.buildComplete !== 'true' || !metadata.corpusSnapshot) throw new Error('Only a verified full index can be packaged')
  await mkdir(outputDirectory, { recursive: true })
  const shortSnapshot = metadata.corpusSnapshot.slice(0, 12)
  const assetName = `grammar-index-schema1-${shortSnapshot}.sqlite.gz`
  const assetPath = path.join(outputDirectory, assetName)
  await pipeline(createReadStream(indexPath), createGzip({ level: 9 }), createWriteStream(assetPath, { flags: 'wx' }))
  const [assetHash, databaseHash, assetStats, databaseStats, packageJson] = await Promise.all([digestFile(assetPath), digestFile(indexPath), stat(assetPath), stat(indexPath), readFile(path.join(projectRoot, 'package.json'), 'utf8').then(JSON.parse)])
  const provenance = { artifactKey: process.env.GRAMMAR_ARTIFACT_KEY || '', repositorySha: process.env.GRAMMAR_REPOSITORY_SHA || '', corpusRepositorySha: process.env.GRAMMAR_CORPUS_SHA || '', ftmlSha: process.env.GRAMMAR_FTML_SHA || '', rustcIdentity: process.env.GRAMMAR_RUSTC_IDENTITY || '', profile: 'grammar-index', cargoFeatures: [] }
  if (Object.entries(provenance).some(([key, value]) => !['cargoFeatures', 'profile'].includes(key) && !value)) throw new Error('GRAMMAR_ARTIFACT_KEY, GRAMMAR_REPOSITORY_SHA, GRAMMAR_CORPUS_SHA, GRAMMAR_FTML_SHA, and GRAMMAR_RUSTC_IDENTITY are required')
  const manifest = {
    manifestVersion: 1,
    applicationVersion: packageJson.version,
    asset: { name: assetName, compression: 'gzip', bytes: assetStats.size, sha256: assetHash, uncompressedBytes: databaseStats.size, uncompressedSha256: databaseHash },
    corpus: { snapshot: metadata.corpusSnapshot, pages: Number(totals.pages), blocks: Number(totals.blocks), analyses: Number(totals.analyses), coverage: Object.fromEntries(coverageRows.map((row) => [row.status, Number(row.count)])), proseIncluded: false },
    analyzer: { schemaVersion: Number(metadata.schemaVersion), analyzerVersion: metadata.analyzerVersion, registryVersion: metadata.registryVersion, registryCount: Number(metadata.registryCount), cleanerVersion: metadata.cleanerVersion, parser: metadata.parser, spacyVersion: metadata.spacyVersion, modelVersion: metadata.modelVersion },
    provenance,
    license: { corpus: 'Source texts are not included; metadata and derived spans retain the source corpus attribution requirements.', analyzer: 'spaCy and en_core_web_sm retain their upstream licenses and notices.' },
    diagnostics: { builtAt: metadata.builtAt, complete: true },
  }
  const manifestPath = path.join(outputDirectory, `${assetName}.manifest.json`)
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' })
  const manifestSha256 = await digestFile(manifestPath)
  console.log(JSON.stringify({ assetPath, manifestPath, manifestSha256, ...manifest.asset }, null, 2))
}

main().catch((error) => {
  console.error(error.stack || error.message)
  process.exitCode = 1
})
