// Builds the install icons in public/icons from src/app/icon.svg:  node scripts/make-icons.mjs
import sharp from 'sharp'
import { readFileSync } from 'node:fs'

const svg = readFileSync('src/app/icon.svg', 'utf8')
const square = svg.replace(' rx="7"', '') // a maskable icon is cropped by the phone, so no rounded corners of its own
const maskable = square.replace('viewBox="0 0 32 32"', 'viewBox="-6 -6 44 44"').replace('<rect width="32"', '<rect x="-6" y="-6" width="44" height="44" fill="#0F2A4A"/><rect width="32"')

for (const size of [192, 512]) await sharp(Buffer.from(svg), { density: 72 * size / 32 }).resize(size, size).png().toFile(`public/icons/icon-${size}.png`)
await sharp(Buffer.from(maskable), { density: 72 * 512 / 44 }).resize(512, 512).png().toFile('public/icons/icon-maskable-512.png')
console.log('icons written to public/icons')
