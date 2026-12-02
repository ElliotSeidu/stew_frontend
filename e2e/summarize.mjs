// Aggregate sweep JSON into a short markdown table. Usage: node e2e/summarize.mjs <dir>
import fs from 'node:fs'
const dir = process.argv[2] + '/sweep'
const rows = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8')))
const by = (k) => rows.reduce((m, r) => ((m[r[k]] = (m[r[k]] || 0) + 1), m), {})
const sc = rows.filter((r) => r.axeSeriousCritical > 0)
const ov = rows.filter((r) => r.overflowX)
const ce = rows.filter((r) => r.consoleErrors.length)
const csp = rows.filter((r) => r.csp.length)
const rules = {}
for (const r of rows) for (const v of r.axe) rules[v.id + ' (' + v.impact + ')'] = (rules[v.id + ' (' + v.impact + ')'] || 0) + 1
const names = (a) => [...new Set(a.map((r) => r.name))].join(', ') || 'none'
console.log(`Shots: ${rows.length} (${JSON.stringify(by('project'))}, ${JSON.stringify(by('theme'))})`)
console.log(`Routes with serious/critical axe violations: ${sc.length} shots -> ${names(sc)}`)
console.log(`Horizontal overflow: ${ov.length} shots -> ${names(ov)}`)
console.log(`Console errors: ${ce.length} shots -> ${names(ce)}`)
console.log(`CSP violations logged: ${csp.length}`)
console.log('Axe rules hit (shots):', JSON.stringify(rules, null, 1))
