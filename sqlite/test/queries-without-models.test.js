const impl = require.resolve('../index')
const cds = require('@sap/cds')
const { expect } = cds.test

// eslint-disable-next-line no-global-assign
if (!cds.DatabaseService.prototype.isDatabaseService) describe = describe.skip

describe('Queries without models', () => {
  beforeAll(async () => {
    let db = cds.db = await cds.connect.to({ impl })
    await db.run(['CREATE table T1 (a,b)', 'CREATE table T2 (c,d,e)'])
  })

  it(`should SELECT.from('sqlite.schema')`, async () => {
    const Schema = 'sqlite.schema'
    const entries = await SELECT.from(Schema)
    expect(entries).to.containSubset([
      { type: 'table', name: 'T1' },
      { type: 'table', name: 'T2' },
    ])
  })

  it(`should SELECT('type','name').from('sqlite.schema')`, async () => {
    const Schema = 'sqlite.schema'
    const entries = await SELECT('type', 'name').from(Schema)
    expect(entries).to.containSubset([
      { type: 'table', name: 'T1' },
      { type: 'table', name: 'T2' },
    ])
  })

  it(`should SELECT.from('sqlite.schema', e =>{...})`, async () => {
    const Schema = 'sqlite.schema'
    const entries = await SELECT.from(Schema, e => {
      e.type, e.name
    })
    expect(entries).to.containSubset([
      { type: 'table', name: 'T1' },
      { type: 'table', name: 'T2' },
    ])
  })

  it(`should SELECT.from('sqlite.schema').where({name:'T1'})`, async () => {
    const Schema = 'sqlite.schema'
    const entries = await SELECT.from(Schema).where({ name: 'T1' })
    expect(entries).to.containSubset([{ type: 'table', name: 'T1' }])
  })
})

describe('Queries not in models', () => {
  beforeAll(async () => {
    let model = cds.linked(`entity Foo { key ID : UUID; bar: String }`)
    let db = cds.db = await cds.connect.to({ impl, model })
    await db.run(['CREATE table T1 (a,b)', 'CREATE table T2 (c,d,e)'])
  })

  it(`should SELECT.from('sqlite.schema')`, async () => {
    const Schema = 'sqlite.schema'
    const entries = await SELECT.from(Schema)
    expect(entries).to.containSubset([
      { type: 'table', name: 'T1' },
      { type: 'table', name: 'T2' },
    ])
  })

  it(`should SELECT.from('T1')`, async () => {
    await cds.run('INSERT into T1 values (1,2)')
    const entries = await SELECT.from('T1')
    expect(entries).to.deep.equal([{ a: 1, b: 2 }])
  })

  it(`should fail for SELECT.from('not_in_db')`, async () => {
    const q = SELECT.from('not_in_db')
    expect(q).to.be.rejectedWith('no such table')
  })

  describe('streamed', () => {
    let unhandled
    const onUnhandled = err => unhandled.push(err)
    beforeEach(() => {
      unhandled = []
      process.on('unhandledRejection', onUnhandled)
    })
    afterEach(() => {
      process.off('unhandledRejection', onUnhandled)
    })
    // the rejections of the closed streams settle after the loop
    const settled = () => new Promise(resolve => setTimeout(resolve, 10))

    it(`should reject the loop when a row of SELECT.from('S1') fails`, async () => {
      let error
      await cds.tx(async () => {
        await cds.run(`CREATE table S1 (a,b)`)
        await cds.run(`INSERT into S1 values ('a',2)`)
        try {
          for await (const row of SELECT.from('S1')) row // eslint-disable-line no-unused-expressions
        } catch (err) { error = err }
      })
      await settled()
      expect(error).to.be.instanceOf(SyntaxError)
      expect(unhandled).to.deep.equal([])
    })

    it(`should close SELECT.from('S2') when the loop is left early`, async () => {
      const rows = []
      await cds.tx(async () => {
        await cds.run(`CREATE table S2 (a,b)`)
        await cds.run(`INSERT into S2 select value, value from json_each('[${Array.from({ length: 100 }, (_, i) => i)}]')`)
        for await (const row of SELECT.from('S2')) {
          rows.push(row)
          break
        }
      })
      await settled()
      expect(rows).to.have.length(1)
      expect(unhandled).to.deep.equal([])
    })
  })
})
