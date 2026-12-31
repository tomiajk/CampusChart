// Validate the complete contract, then optionally check the running
// public-only rehearsal. Never send credentials or perform mutations.
const Parser = require('@apidevtools/swagger-parser')
const Ajv = require('ajv/dist/2020')
const assert = require('node:assert/strict')
const path = require('node:path')

async function main() {
  const spec = await Parser.validate(path.join(__dirname, '..', 'openapi.yaml'))
  const operations = Object.values(spec.paths).flatMap(Object.keys)
  console.log(spec.info.version, Object.keys(spec.paths).length, 'paths,', operations.length, 'operations')
  const ajv = new Ajv({ strict: false, validateFormats: false })
  for (const schema of Object.values(spec.components.schemas)) ajv.compile(schema)
  const base = process.argv[2]
  if (!base) return
  const origin = new URL(base)
  assert.equal(origin.hostname, '127.0.0.1')
  for (const route of ['/health/live', '/health/ready', '/v1/capabilities', '/v1/badges', '/v1/charts']) {
    const response = await fetch(new URL(route, origin), {signal: AbortSignal.timeout(5000), redirect: 'error'})
    assert.equal(response.status, route.startsWith('/health/') ? 204 : 200, route)
    assert.match(response.headers.get('x-request-id') || '', /^[0-9a-f]{32}$/)
    assert.equal(response.headers.get('cache-control'), route === '/v1/charts' ? 'public, no-cache, must-revalidate' : 'no-store')
    const expected = spec.paths[route].get.responses[response.status]
    if (response.status === 204) {
      assert.equal(await response.text(), '')
    } else {
      const body = await response.json()
      assert(ajv.validate(expected.content['application/json'].schema, body), ajv.errorsText())
      if (route === '/v1/capabilities') {
        assert.deepEqual(body.capabilities.slice().sort(), ['badges.catalogue', 'charts.current', 'charts.history'])
      }
    }
    console.log(route, response.status)
  }
  for (const route of ['/v1/me/analytics', '/v1/staff/roles']) {
    const response = await fetch(new URL(route, origin), {signal: AbortSignal.timeout(5000), redirect: 'error'})
    assert.equal(response.status, 404, route)
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
