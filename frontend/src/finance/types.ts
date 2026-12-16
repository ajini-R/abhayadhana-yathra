// Finance data from /api/finance (Step 9). Every amount is TEXT like "1234.50" (exact decimals).
import type { DonationMethod } from '../admin/types';

export type FinanceRole = 'admin' | 'treasurer';
export type PaymentMethod = DonationMethod;
export interface Category { id: number; name: string; isActive: boolean; sortOrder: number; expenseCount: number }
export interface Expense {
  id: number; amount: string; spentOn: string; description: string; paidTo: string; method: PaymentMethod;
  categoryId: number; categoryName: string; projectId: number | null; projectTitle: string | null;
  hasReceipt: boolean; recordedBy: string | null; createdAt: string; deletedAt: string | null;
}
export interface Income {
  id: number; kind: 'opening_balance' | 'other'; amount: string; receivedOn: string; source: string; method: PaymentMethod; note: string;
  projectId: number | null; projectTitle: string | null; recordedBy: string | null; createdAt: string; deletedAt: string | null;
}
export interface FinanceProject {
  id: number; title: string; status: string; progressStatus: string; endDate: string | null;
  goal: string | null; raised: string; spent: string; balance: string; budgetTotal: string; percentRaised: number | null;
}
export interface BudgetLine {
  categoryId: number; categoryName: string; planned: string | null; actual: string; percentUsed: number | null;
  status: 'ok' | 'near' | 'over' | 'unplanned';
}
export interface ProjectDetail extends FinanceProject {
  budget: BudgetLine[];
  need: null | { missing: string; weeksLeft: number; perWeek: string | null; reached: boolean; ended?: boolean };
}
export interface Summary {
  period: { from: string; to: string };
  income: { donations: string; other: string; total: string };
  expenses: string; net: string;
  openingBalance: { amount: string; date: string } | null;
  balanceNow: string; balanceAtEnd: string;
  monthly: { month: string; income: string; expenses: string }[];
  byCategory: { categoryId: number; name: string; amount: string }[];
  forecast: { last30Days: string; perDay: string; runwayDays: number | null };
  missingReceipts: number;
  budgetWarnings: { projectId: number; projectTitle: string; category: string; planned: string; actual: string; status: 'near' | 'over' }[];
}
export interface Txn {
  date: string; type: 'donation' | 'income' | 'opening' | 'expense'; description: string; category: string; project: string;
  method: string; moneyIn: string | null; moneyOut: string | null;
}
export interface TxnReport { from: string; to: string; projectName: string; rows: Txn[]; totalIn: string; totalOut: string; net: string }
