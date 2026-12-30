import { z } from 'zod'

const TRUE_VALUES = new Set(['true', '1', 'yes', 'on'])
const FALSE_VALUES = new Set(['false', '0', 'no', 'off', ''])

/**
 * z.coerce.boolean() memakai Boolean(value), sehingga string 'false' dan '0' menjadi true.
 * Helper ini membaca isi string-nya, dan menolak nilai yang tidak dikenal.
 */
export function booleanFromString(defaultValue: boolean) {
  return z.string().optional().transform((value, ctx) => {
    if (value === undefined) return defaultValue
    const normalized = value.trim().toLowerCase()
    if (TRUE_VALUES.has(normalized)) return true
    if (FALSE_VALUES.has(normalized)) return false
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Nilai boolean tidak dikenal: '${value}'. Gunakan true atau false.` })
    return z.NEVER
  })
}
