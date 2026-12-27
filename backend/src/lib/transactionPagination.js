import { z } from 'zod'

const paginationSchema = z.object({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number)
    .refine(Number.isSafeInteger),
  pageSize: z.string().regex(/^[1-9]\d*$/).transform(Number)
    .refine(Number.isSafeInteger).refine(value => value <= 100)
})

export function parseTransactionPagination(query) {
  const hasPage = query.page !== undefined
  const hasPageSize = query.pageSize !== undefined

  if (!hasPage && !hasPageSize) return { success: true, data: null }
  if (!hasPage || !hasPageSize) return { success: false }

  const result = paginationSchema.safeParse({
    page: query.page,
    pageSize: query.pageSize
  })

  if (!result.success) return { success: false }

  const offset = (result.data.page - 1) * result.data.pageSize
  if (!Number.isSafeInteger(offset)) return { success: false }

  return { success: true, data: result.data }
}
