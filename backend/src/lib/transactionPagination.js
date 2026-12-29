import { z } from 'zod'

const paginationSchema = z.object({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number)
    .refine(Number.isSafeInteger),
  pageSize: z.string().regex(/^[1-9]\d*$/).transform(Number)
    .refine(Number.isSafeInteger).refine(value => value <= 100),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  fromMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  toMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  type: z.enum(['income', 'expense', 'investment']).optional(),
  categoryId: z.string().uuid().optional(),
  creditCardId: z.union([z.string().uuid(), z.literal('none')]).optional(),
  search: z.string().trim().max(100).optional()
})

export function parseTransactionPagination(query) {
  const hasPage = query.page !== undefined
  const hasPageSize = query.pageSize !== undefined

  if (!hasPage && !hasPageSize) {
    return { success: true, data: null }
  }
  if (!hasPage || !hasPageSize) return { success: false }

  const input = {
    page: query.page,
    pageSize: query.pageSize,
    ...(query.month !== undefined ? { month: query.month } : {}),
    ...(query.fromMonth !== undefined ? { fromMonth: query.fromMonth } : {}),
    ...(query.toMonth !== undefined ? { toMonth: query.toMonth } : {}),
    ...(query.type !== undefined ? { type: query.type } : {}),
    ...(query.categoryId !== undefined ? { categoryId: query.categoryId } : {}),
    ...(query.creditCardId !== undefined ? { creditCardId: query.creditCardId } : {}),
    ...(query.search !== undefined ? { search: query.search } : {})
  }
  const result = paginationSchema.safeParse(input)

  if (!result.success) return { success: false }
  const { month, fromMonth, toMonth } = result.data
  if (month && (fromMonth || toMonth)) return { success: false }
  if (Boolean(fromMonth) !== Boolean(toMonth)) return { success: false }
  if (fromMonth && fromMonth > toMonth) return { success: false }

  const offset = (result.data.page - 1) * result.data.pageSize
  if (!Number.isSafeInteger(offset)) return { success: false }

  return { success: true, data: result.data }
}
