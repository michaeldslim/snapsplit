import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as SQLite from 'expo-sqlite';

import type { AppSettings, Expense, ExpenseCategory, PaymentMethod, Trip, TripSummary } from '@/types';

const DB_NAME = 'snapsplit.db';
const RECEIPTS_DIR = `${FileSystem.documentDirectory}receipts`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          base_currency TEXT NOT NULL DEFAULT 'KRW',
          card_fee_percent REAL NOT NULL DEFAULT 2.5
        );
        INSERT OR IGNORE INTO settings (id, base_currency, card_fee_percent) VALUES (1, 'KRW', 2.5);

        CREATE TABLE IF NOT EXISTS trips (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          default_currency TEXT NOT NULL,
          start_date TEXT,
          end_date TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expenses (
          id TEXT PRIMARY KEY NOT NULL,
          trip_id TEXT NOT NULL,
          title TEXT NOT NULL,
          amount_local REAL NOT NULL,
          currency TEXT NOT NULL,
          category TEXT NOT NULL,
          payment_method TEXT NOT NULL,
          exchange_rate REAL NOT NULL,
          amount_base REAL NOT NULL,
          card_fee_percent REAL NOT NULL,
          amount_base_with_fee REAL NOT NULL,
          receipt_uri TEXT,
          note TEXT,
          spent_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE
        );
      `);

      const tripColumns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(trips)`);
      if (!tripColumns.some((c) => c.name === 'budget_base')) {
        await db.execAsync(`ALTER TABLE trips ADD COLUMN budget_base REAL`);
      }
      if (!tripColumns.some((c) => c.name === 'daily_budget_base')) {
        await db.execAsync(`ALTER TABLE trips ADD COLUMN daily_budget_base REAL`);
      }

      await db.runAsync(`UPDATE trips SET name = REPLACE(name, '2025', '2027') WHERE name LIKE '%2025%'`);

      return db;
    })();
  }
  return dbPromise;
}

export async function initDatabase() {
  await FileSystem.makeDirectoryAsync(RECEIPTS_DIR, { intermediates: true }).catch(() => undefined);
  return getDb();
}

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ base_currency: string; card_fee_percent: number }>(
    'SELECT base_currency, card_fee_percent FROM settings WHERE id = 1',
  );
  return {
    baseCurrency: row?.base_currency ?? 'KRW',
    cardFeePercent: row?.card_fee_percent ?? 2.5,
  };
}

export async function updateSettings(partial: Partial<AppSettings>) {
  const db = await getDb();
  const current = await getSettings();
  const next = { ...current, ...partial };
  await db.runAsync(
    'UPDATE settings SET base_currency = ?, card_fee_percent = ? WHERE id = 1',
    next.baseCurrency,
    next.cardFeePercent,
  );
}

export async function createTrip(input: {
  name: string;
  defaultCurrency: string;
  budgetBase?: number | null;
  startDate?: string | null;
  endDate?: string | null;
}): Promise<Trip> {
  const db = await getDb();
  const trip: Trip = {
    id: Crypto.randomUUID(),
    name: input.name.trim(),
    defaultCurrency: input.defaultCurrency.toUpperCase(),
    budgetBase: input.budgetBase ?? null,
    dailyBudgetBase: null,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    createdAt: new Date().toISOString(),
  };
  await db.runAsync(
    `INSERT INTO trips (id, name, default_currency, budget_base, daily_budget_base, start_date, end_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    trip.id,
    trip.name,
    trip.defaultCurrency,
    trip.budgetBase,
    trip.dailyBudgetBase,
    trip.startDate,
    trip.endDate,
    trip.createdAt,
  );
  return trip;
}

export async function updateTripBudgets(
  tripId: string,
  budgetBase: number | null,
  dailyBudgetBase: number | null,
) {
  const db = await getDb();
  await db.runAsync(
    'UPDATE trips SET budget_base = ?, daily_budget_base = ? WHERE id = ?',
    budgetBase,
    dailyBudgetBase,
    tripId,
  );
}

export async function listTrips(): Promise<TripSummary[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    default_currency: string;
    budget_base: number | null;
    daily_budget_base: number | null;
    start_date: string | null;
    end_date: string | null;
    created_at: string;
    expense_count: number;
    total_base: number | null;
  }>(`
    SELECT t.*,
      COUNT(e.id) AS expense_count,
      COALESCE(SUM(e.amount_base_with_fee), 0) AS total_base
    FROM trips t
    LEFT JOIN expenses e ON e.trip_id = t.id
    GROUP BY t.id
    ORDER BY t.created_at DESC
  `);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    defaultCurrency: row.default_currency,
    budgetBase: row.budget_base ?? null,
    dailyBudgetBase: row.daily_budget_base ?? null,
    startDate: row.start_date,
    endDate: row.end_date,
    createdAt: row.created_at,
    expenseCount: row.expense_count,
    totalBase: row.total_base ?? 0,
  }));
}

export async function getTrip(tripId: string): Promise<Trip | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    default_currency: string;
    budget_base: number | null;
    daily_budget_base: number | null;
    start_date: string | null;
    end_date: string | null;
    created_at: string;
  }>('SELECT * FROM trips WHERE id = ?', tripId);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    defaultCurrency: row.default_currency,
    budgetBase: row.budget_base ?? null,
    dailyBudgetBase: row.daily_budget_base ?? null,
    startDate: row.start_date,
    endDate: row.end_date,
    createdAt: row.created_at,
  };
}

export async function deleteTrip(tripId: string) {
  const db = await getDb();
  await db.runAsync('DELETE FROM trips WHERE id = ?', tripId);
}

function mapExpense(row: Record<string, unknown>): Expense {
  return {
    id: row.id as string,
    tripId: row.trip_id as string,
    title: row.title as string,
    amountLocal: row.amount_local as number,
    currency: row.currency as string,
    category: row.category as ExpenseCategory,
    paymentMethod: row.payment_method as PaymentMethod,
    exchangeRate: row.exchange_rate as number,
    amountBase: row.amount_base as number,
    cardFeePercent: row.card_fee_percent as number,
    amountBaseWithFee: row.amount_base_with_fee as number,
    receiptUri: (row.receipt_uri as string | null) ?? null,
    note: (row.note as string | null) ?? null,
    spentAt: row.spent_at as string,
    createdAt: row.created_at as string,
  };
}

export async function listExpenses(tripId: string): Promise<Expense[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM expenses WHERE trip_id = ? ORDER BY spent_at DESC, created_at DESC',
    tripId,
  );
  return rows.map(mapExpense);
}

export async function getTripTotals(tripId: string) {
  const db = await getDb();
  const row = await db.getFirstAsync<{ total: number | null; count: number }>(
    `SELECT COALESCE(SUM(amount_base_with_fee), 0) AS total, COUNT(*) AS count FROM expenses WHERE trip_id = ?`,
    tripId,
  );
  return { totalBase: row?.total ?? 0, count: row?.count ?? 0 };
}

export async function getCategoryBreakdown(tripId: string) {
  const db = await getDb();
  const rows = await db.getAllAsync<{ category: ExpenseCategory; total: number }>(
    `SELECT category, COALESCE(SUM(amount_base_with_fee), 0) AS total
     FROM expenses WHERE trip_id = ? GROUP BY category`,
    tripId,
  );
  return rows;
}

export async function persistReceiptImage(tempUri: string): Promise<string> {
  const ext = tempUri.split('.').pop()?.split('?')[0] ?? 'jpg';
  const dest = `${RECEIPTS_DIR}/${Crypto.randomUUID()}.${ext}`;
  await FileSystem.copyAsync({ from: tempUri, to: dest });
  return dest;
}

export async function createExpense(input: {
  tripId: string;
  title: string;
  amountLocal: number;
  currency: string;
  category: ExpenseCategory;
  paymentMethod: PaymentMethod;
  exchangeRate: number;
  amountBase: number;
  cardFeePercent: number;
  amountBaseWithFee: number;
  receiptUri?: string | null;
  note?: string | null;
  spentAt: string;
}): Promise<Expense> {
  const db = await getDb();
  const expense: Expense = {
    id: Crypto.randomUUID(),
    tripId: input.tripId,
    title: input.title.trim(),
    amountLocal: input.amountLocal,
    currency: input.currency.toUpperCase(),
    category: input.category,
    paymentMethod: input.paymentMethod,
    exchangeRate: input.exchangeRate,
    amountBase: input.amountBase,
    cardFeePercent: input.cardFeePercent,
    amountBaseWithFee: input.amountBaseWithFee,
    receiptUri: input.receiptUri ?? null,
    note: input.note?.trim() || null,
    spentAt: input.spentAt,
    createdAt: new Date().toISOString(),
  };

  await db.runAsync(
    `INSERT INTO expenses (
      id, trip_id, title, amount_local, currency, category, payment_method,
      exchange_rate, amount_base, card_fee_percent, amount_base_with_fee,
      receipt_uri, note, spent_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    expense.id,
    expense.tripId,
    expense.title,
    expense.amountLocal,
    expense.currency,
    expense.category,
    expense.paymentMethod,
    expense.exchangeRate,
    expense.amountBase,
    expense.cardFeePercent,
    expense.amountBaseWithFee,
    expense.receiptUri,
    expense.note,
    expense.spentAt,
    expense.createdAt,
  );

  return expense;
}

export async function getExpense(expenseId: string): Promise<Expense | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM expenses WHERE id = ?', expenseId);
  return row ? mapExpense(row) : null;
}

export async function updateExpense(
  expenseId: string,
  input: {
    title: string;
    amountLocal: number;
    currency: string;
    category: ExpenseCategory;
    paymentMethod: PaymentMethod;
    exchangeRate: number;
    amountBase: number;
    cardFeePercent: number;
    amountBaseWithFee: number;
    receiptUri?: string | null;
    note?: string | null;
    spentAt: string;
  },
): Promise<Expense> {
  const db = await getDb();
  const existing = await getExpense(expenseId);
  if (!existing) {
    throw new Error('지출을 찾을 수 없습니다.');
  }

  const expense: Expense = {
    ...existing,
    title: input.title.trim(),
    amountLocal: input.amountLocal,
    currency: input.currency.toUpperCase(),
    category: input.category,
    paymentMethod: input.paymentMethod,
    exchangeRate: input.exchangeRate,
    amountBase: input.amountBase,
    cardFeePercent: input.cardFeePercent,
    amountBaseWithFee: input.amountBaseWithFee,
    receiptUri: input.receiptUri ?? null,
    note: input.note?.trim() || null,
    spentAt: input.spentAt,
  };

  await db.runAsync(
    `UPDATE expenses SET
      title = ?, amount_local = ?, currency = ?, category = ?, payment_method = ?,
      exchange_rate = ?, amount_base = ?, card_fee_percent = ?, amount_base_with_fee = ?,
      receipt_uri = ?, note = ?, spent_at = ?
     WHERE id = ?`,
    expense.title,
    expense.amountLocal,
    expense.currency,
    expense.category,
    expense.paymentMethod,
    expense.exchangeRate,
    expense.amountBase,
    expense.cardFeePercent,
    expense.amountBaseWithFee,
    expense.receiptUri,
    expense.note,
    expense.spentAt,
    expenseId,
  );

  return expense;
}

export async function deleteExpense(expenseId: string) {
  const db = await getDb();
  await db.runAsync('DELETE FROM expenses WHERE id = ?', expenseId);
}