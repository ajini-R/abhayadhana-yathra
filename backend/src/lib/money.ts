import { z } from 'zod';

/**
 * Shared rules for money (Steps 8 and 9).
 *
 * Money travels as TEXT like "5000" or "5000.50" and is stored as NUMERIC(12,2).
 * Why not a JavaScript number? Numbers are binary floats: 0.1 + 0.2 = 0.30000000000000004.
 * PostgreSQL's NUMERIC does exact decimal maths, so all adding up happens in SQL.
 */
export const amountSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim().replace(/,/g, ''))
  .refine((v) => /^\d{1,10}(\.\d{1,2})?$/.test(v), 'Enter an amount in rupees, like 5000 or 5000.50')
  .refine((v) => Number(v) > 0, 'The amount must be more than 0');

/** Today's date in Sri Lanka as "YYYY-MM-DD" (the server itself may run in another time zone). */
export function todayInSriLanka(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

/** A real calendar date, not in the future. */
export const pastDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date')
  .refine((d) => !Number.isNaN(Date.parse(d)), 'Choose a real date')
  .refine((d) => d <= todayInSriLanka(), 'The date cannot be in the future');

/** A date used in filters (?from= / ?to=). Invalid values are simply ignored. */
export const filterDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)));

export const PAYMENT_METHODS = ['bank_transfer', 'cash', 'online_transfer', 'other'] as const;
