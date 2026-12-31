import { webkit, devices } from 'playwright'

const mode = process.argv[2] || 'desktop'
const url = process.argv[3] || 'https://admin.sprinklespoon.in'

if (!['desktop', 'iphone'].includes(mode)) {
  throw new Error('Choose "desktop" or "iphone".')
}

const browser = await webkit.launch({ headless: false })
const context = mode === 'iphone'
  ? await browser.newContext({ ...devices['iPhone 13'] })
  : await browser.newContext({ viewport: { width: 1366, height: 768 } })
const page = await context.newPage()

await page.goto(url, { waitUntil: 'domcontentloaded' })
console.log(`Opened ${url} in ${mode === 'iphone' ? 'iPhone-sized' : 'desktop'} WebKit. Close the browser window to exit.`)

await new Promise(resolve => browser.on('disconnected', resolve))
