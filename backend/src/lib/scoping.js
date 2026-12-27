export class ScopingError extends Error {
  constructor(statusCode = 404) {
    super(statusCode === 401 ? 'Autenticação necessária.' : 'Recurso não encontrado.')
    this.name = 'ScopingError'
    this.statusCode = statusCode
    this.code = statusCode === 401 ? 'UNAUTHENTICATED' : 'NOT_FOUND'
  }
}

export function assertActor(actor) {
  if (!actor || typeof actor.userId !== 'string' || !actor.userId) throw new ScopingError(401)
  return actor
}

export function ownerWhere(actor, extra = {}) {
  assertActor(actor)
  return { ...extra, userId: actor.userId }
}

export function parentOwnerWhere(actor, relationField, extra = {}) {
  assertActor(actor)
  return { ...extra, [relationField]: { ...(extra[relationField] ?? {}), userId: actor.userId } }
}

export async function assertOwnedResource(db, model, id, actor, options = {}) {
  assertActor(actor)
  const resource = await db[model].findFirst({ where: ownerWhere(actor, { id }), ...options })
  if (!resource) throw new ScopingError(404)
  return resource
}
