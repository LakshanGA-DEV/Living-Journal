// Writes base64 twins of the models into dist/, for hosts that will not serve .glb to every visitor.
import fs from 'node:fs'
for (const n of ['room', 'character', 'vehicles']) fs.writeFileSync(`dist/assets/${n}.glb.json`, JSON.stringify({ b64: fs.readFileSync(`dist/assets/${n}.glb`).toString('base64') }))
