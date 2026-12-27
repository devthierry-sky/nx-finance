import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../generated/prisma/client.ts'

let client

function getClient() {
  if (client) return client

  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('DATABASE_URL não foi definida no arquivo .env')
  }

  client = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
  return client
}

export const prisma = new Proxy({}, {
  get(_target, property) {
    const value = Reflect.get(getClient(), property)
    return typeof value === 'function' ? value.bind(getClient()) : value
  }
})
