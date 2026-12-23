import { z } from 'zod'

export const dateOnlySchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato YYYY-MM-DD.')
  .refine(value => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
  }, 'Data inválida.')

export const numberInputSchema = z.union([
  z.number().finite(),
  z.string().trim().min(1)
]).transform(value => (typeof value === 'number' ? value : Number(value.replace(',', '.'))))
  .refine(value => Number.isFinite(value), 'Valor numérico inválido.')

export const positiveNumberInput = numberInputSchema.refine(
  value => value > 0,
  'O valor deve ser positivo.'
)

export const nonNegativeNumberInput = numberInputSchema.refine(
  value => value >= 0,
  'O valor não pode ser negativo.'
)

export function parseOrRespond(schema, body, res) {
  const result = schema.safeParse(body ?? {})

  if (!result.success) {
    res.status(400).json({
      error: 'Dados inválidos.',
      details: result.error.flatten()
    })
    return null
  }

  return result.data
}
