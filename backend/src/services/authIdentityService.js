export async function findOrCreateUserByExternalIdentity({ db, issuer, subject, email, emailVerified = false }) {
  if (!db?.externalIdentity || !db?.user) throw new TypeError('db identity models are required')
  const where = { issuer_subject: { issuer, subject } }
  const existing = await db.externalIdentity.findUnique({ where, include: { user: true } })
  if (existing) return existing.user

  const verifiedEmail = emailVerified && typeof email === 'string' && email.trim()
    ? email.trim().toLowerCase()
    : null

  try {
    return await db.$transaction(async tx => {
      const racedIdentity = await tx.externalIdentity.findUnique({ where, include: { user: true } })
      if (racedIdentity) return racedIdentity.user

      const emailUser = verifiedEmail
        ? await tx.user.findUnique({ where: { email: verifiedEmail } })
        : null
      const linkedUser = emailUser?.emailVerifiedAt ? emailUser : null
      const user = linkedUser
        ? await tx.user.update({
            where: { id: linkedUser.id },
            data: { emailVerifiedAt: linkedUser.emailVerifiedAt ?? new Date() }
          })
        : await tx.user.create({
            data: verifiedEmail && !emailUser ? { email: verifiedEmail, emailVerifiedAt: new Date() } : {}
          })
      await tx.externalIdentity.create({ data: { issuer, subject, userId: user.id } })
      return user
    })
  } catch (error) {
    if (error?.code !== 'P2002') throw error
    const raced = await db.externalIdentity.findUnique({ where, include: { user: true } })
    if (raced) return raced.user

    if (verifiedEmail) {
      const linkedUser = await db.user.findUnique({ where: { email: verifiedEmail } })
      if (linkedUser?.emailVerifiedAt) {
        try {
          if (!linkedUser.emailVerifiedAt) {
            await db.user.update({ where: { id: linkedUser.id }, data: { emailVerifiedAt: new Date() } })
          }
          await db.externalIdentity.create({ data: { issuer, subject, userId: linkedUser.id } })
          return linkedUser
        } catch (linkError) {
          if (linkError?.code !== 'P2002') throw linkError
          const racedLink = await db.externalIdentity.findUnique({ where, include: { user: true } })
          if (racedLink) return racedLink.user
        }
      }
    }
    throw error
  }
}
