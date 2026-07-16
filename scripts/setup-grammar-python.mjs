import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const environment = path.join(projectRoot, '.cache/grammar/venv')
const python = process.env.PYTHON || 'python3'

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: projectRoot, stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`)))
  })
}

const probe = await new Promise((resolve, reject) => {
  const child = spawn(python, ['-c', 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")'])
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.once('error', reject)
  child.once('exit', (code) => code === 0 ? resolve(output.trim()) : reject(new Error(`${python} version probe failed`)))
})
if (probe !== '3.12') throw new Error(`Python 3.12 is required, found ${probe}`)
await run(python, ['-m', 'venv', environment])
await run(path.join(environment, 'bin/python'), ['-m', 'pip', 'install', '--upgrade', 'pip'])
await run(path.join(environment, 'bin/python'), ['-m', 'pip', 'install', 'click==8.1.8', 'spacy==3.8.14', 'https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl'])
await run(path.join(environment, 'bin/python'), ['-c', 'import spacy; nlp=spacy.load("en_core_web_sm"); assert spacy.__version__ == "3.8.14"; assert nlp.meta["version"] == "3.8.0"; print("spaCy 3.8.14 / en_core_web_sm 3.8.0 ready")'])
