import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'

const source = await readFile(new URL('../src/sun.svg', import.meta.url))
const icon = new Resvg(source, { fitTo: { mode: 'width', value: 512 } })
await mkdir('build', { recursive: true })
await writeFile('build/icon.png', icon.render().asPng())
