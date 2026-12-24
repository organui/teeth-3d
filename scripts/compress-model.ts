// Compresses the runtime model with meshopt (EXT_meshopt_compression) and
// vertex quantization, keeping every node, its name and its extras. Viewers
// read it with GLTFLoader.setMeshoptDecoder, using the decoder that ships in
// three/addons/libs/meshopt_decoder.module.js.
//
// prepare-model.ts compresses as it writes the GLB. Run this file on its own
// (`bun run compress:model`) to compress the committed GLB in place and update
// the manifest without downloading the sources again.
import { createHash } from 'node:crypto'
import { type Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const isCompressed = (doc: Document) =>
  doc
    .getRoot()
    .listExtensionsUsed()
    .some((e) => e.extensionName === 'EXT_meshopt_compression')

export async function modelIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
}

export async function compress(doc: Document) {
  await MeshoptEncoder.ready
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }))
  return doc
}

// Reads a runtime model, failing if it is not meshopt-compressed.
export async function readCompressed(bytes: Uint8Array) {
  const doc = await (await modelIO()).readBinary(bytes)
  if (!isCompressed(doc))
    throw new Error('The runtime model is not meshopt-compressed; run bun run compress:model')
  return doc
}

if (import.meta.main) {
  const file = 'public/models/teeth.glb'
  const io = await modelIO()
  const before = new Uint8Array(await Bun.file(file).arrayBuffer())
  const doc = await io.readBinary(before)
  if (isCompressed(doc)) throw new Error(`${file} is already compressed.`)
  const runtime = await io.writeBinary(await compress(doc))
  await Bun.write(file, runtime)
  const manifestFile = 'public/models/manifest.json'
  const manifest = await Bun.file(manifestFile).json()
  manifest.runtime = {
    ...manifest.runtime,
    bytes: runtime.byteLength,
    sha256: createHash('sha256').update(runtime).digest('hex'),
  }
  await Bun.write(manifestFile, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`Compressed ${file}: ${before.byteLength} → ${runtime.byteLength} bytes.`)
}
