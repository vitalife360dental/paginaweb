import { readdir, mkdir, copyFile, rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
const allowed = new Set(['.html','.css','.js','.json','.png','.jpg','.jpeg','.svg','.avif','.webp','.ico','.mp4','.mov','.glb','.gltf','.bin','.woff','.woff2']);
const folders = ['assets','catalogo-optica','logo-muela','logo-3d'];
await rm('dist', { recursive: true, force: true });
await mkdir('dist');
async function copy(source, target) {
  await mkdir(target, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const from = join(source, entry.name), to = join(target, entry.name);
    if (entry.isDirectory()) await copy(from, to);
    else if (allowed.has(extname(entry.name).toLowerCase())) await copyFile(from, to);
  }
}
for (const entry of await readdir('.', { withFileTypes: true })) {
  if (entry.isFile() && allowed.has(extname(entry.name).toLowerCase()) && !['package.json','package-lock.json'].includes(entry.name)) await copyFile(entry.name, join('dist', entry.name));
  if (entry.isDirectory() && folders.includes(entry.name)) await copy(entry.name, join('dist', entry.name));
}
console.log('Web pública preparada en dist; configuración, pruebas y funciones fuera del directorio público.');
