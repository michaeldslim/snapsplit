import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as SQLite from 'expo-sqlite';

import { DAILY_LEDGER_ID } from '@/constants/ledger';
import { backupReceiptToGallery } from '@/services/receiptGalleryBackup';
import {
  formatMonthLabel,
  localMonthKeyFromIso,
  monthEndIso,
  monthStartIso,
} from '@/utils/dailySpend';
import type {
  AppSettings,
  Expense,
  ExpenseCategory,
  LedgerKind,
  PaymentMethod,
  Trip,
  TripSummary,
} from '@/types';

const DB_NAME = 'snapsplit.db';
const RECEIPTS_DIR = `${FileSystem.documentDirectory}receipts`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrateLegacyDailyLedger(db: SQLite.SQLiteDatabase, dailyCurrency: string) {
  const legacy = await db.getFirstAsync<{
    id: string;
    budget_base: number | null;
  }>('SELECT id, budget_base FROM trips WHERE id = ?', DAILY_LEDGER_ID);
  if (!legacy) return;

  const expenses = await db.getAllAsync<{ id: string; spent_at: string }>(
    'SELECT id, spent_at FROM expenses WHERE trip_id = ?',
    DAILY_LEDGER_ID,
  );

  const months = new Map<string, { year: number; month: number }>();
  for (const expense of expenses) {
    const key = localMonthKeyFromIso(expense.spent_at);
    if (!key) continue;
    const [yearText, monthText] = key.split('-');
    months.set(key, { year: Number(yearText), month: Number(monthText) });
  }

  const now = new Date();
  if (months.size === 0 && legacy.budget_base != null) {
    months.set(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
      { year: now.getFullYear(), month: now.getMonth() + 1 },
    );
  }

  const ledgerIdByMonth = new Map<string, string>();
  for (const [key, value] of months) {
    const startDate = monthStartIso(value.year, value.month);
    const existing = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM trips WHERE kind = 'daily' AND start_date = ? AND id != ?`,
      startDate,
      DAILY_LEDGER_ID,
    );
    if (existing) {
      ledgerIdByMonth.set(key, existing.id);
      continue;
    }
    const id = Crypto.randomUUID();
    await db.runAsync(
      `INSERT INTO trips (id, name, kind, default_currency, budget_base, daily_budget_base, start_date, end_date, created_at)
       VALUES (?, ?, 'daily', ?, NULL, NULL, ?, ?, ?)`,
      id,
      formatMonthLabel(value.year, value.month),
      dailyCurrency,
      startDate,
      monthEndIso(value.year, value.month),
      new Date().toISOString(),
    );
    ledgerIdByMonth.set(key, id);
  }

  for (const expense of expenses) {
    const key = localMonthKeyFromIso(expense.spent_at);
    const nextTripId = key ? ledgerIdByMonth.get(key) : undefined;
    if (!nextTripId) continue;
    await db.runAsync('UPDATE expenses SET trip_id = ? WHERE id = ?', nextTripId, expense.id);
  }

  const leftover = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM expenses WHERE trip_id = ?',
    DAILY_LEDGER_ID,
  );
  if ((leftover?.count ?? 0) > 0) {
    const fallbackKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let fallbackId = ledgerIdByMonth.get(fallbackKey);
    if (!fallbackId) {
      fallbackId = Crypto.randomUUID();
      await db.runAsync(
        `INSERT INTO trips (id, name, kind, default_currency, budget_base, daily_budget_base, start_date, end_date, created_at)
         VALUES (?, ?, 'daily', ?, NULL, NULL, ?, ?, ?)`,
        fallbackId,
        formatMonthLabel(now.getFullYear(), now.getMonth() + 1),
        dailyCurrency,
        monthStartIso(now.getFullYear(), now.getMonth() + 1),
        monthEndIso(now.getFullYear(), now.getMonth() + 1),
        new Date().toISOString(),
      );
      ledgerIdByMonth.set(fallbackKey, fallbackId);
    }
    await db.runAsync(
      'UPDATE expenses SET trip_id = ? WHERE trip_id = ?',
      fallbackId,
      DAILY_LEDGER_ID,
    );
  }

  if (legacy.budget_base != null) {
    const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const targetId =
      ledgerIdByMonth.get(currentKey) ??
      [...ledgerIdByMonth.entries()].sort(([a], [b]) => b.localeCompare(a))[0]?.[1];
    if (targetId) {
      await db.runAsync(
        'UPDATE trips SET budget_base = COALESCE(budget_base, ?) WHERE id = ?',
        legacy.budget_base,
        targetId,
      );
    }
  }

  await db.runAsync('DELETE FROM trips WHERE id = ?', DAILY_LEDGER_ID);
}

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
      if (!tripColumns.some((c) => c.name === 'kind')) {
        await db.execAsync(`ALTER TABLE trips ADD COLUMN kind TEXT NOT NULL DEFAULT 'trip'`);
      }

      const settingsColumns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(settings)`);
      if (!settingsColumns.some((c) => c.name === 'daily_base_currency')) {
        await db.execAsync(`ALTER TABLE settings ADD COLUMN daily_base_currency TEXT`);
        await db.runAsync(
          `UPDATE settings SET daily_base_currency = COALESCE(daily_base_currency, base_currency, 'KRW') WHERE id = 1`,
        );
      }

      await db.runAsync(`UPDATE trips SET name = REPLACE(name, '2025', '2027') WHERE name LIKE '%2025%'`);
      await db.runAsync(`UPDATE trips SET kind = 'trip' WHERE kind IS NULL OR kind = ''`);

      const settingsRow = await db.getFirstAsync<{
        base_currency: string;
        daily_base_currency: string | null;
      }>('SELECT base_currency, daily_base_currency FROM settings WHERE id = 1');
      const dailyCurrency = (
        settingsRow?.daily_base_currency ??
        settingsRow?.base_currency ??
        'KRW'
      ).toUpperCase();

      await migrateLegacyDailyLedger(db, dailyCurrency);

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
  const row = await db.getFirstAsync<{
    base_currency: string;
    daily_base_currency: string | null;
    card_fee_percent: number;
  }>('SELECT base_currency, daily_base_currency, card_fee_percent FROM settings WHERE id = 1');
  const tripBaseCurrency = row?.base_currency ?? 'KRW';
  return {
    tripBaseCurrency,
    dailyBaseCurrency: row?.daily_base_currency ?? tripBaseCurrency,
    cardFeePercent: row?.card_fee_percent ?? 2.5,
  };
}

export async function updateSettings(partial: Partial<AppSettings>) {
  const db = await getDb();
  const current = await getSettings();
  const next = { ...current, ...partial };
  await db.runAsync(
    'UPDATE settings SET base_currency = ?, daily_base_currency = ?, card_fee_percent = ? WHERE id = 1',
    next.tripBaseCurrency,
    next.dailyBaseCurrency,
    next.cardFeePercent,
  );
  await db.runAsync(
    `UPDATE trips SET default_currency = ? WHERE kind = 'daily'`,
    next.dailyBaseCurrency,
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
    kind: 'trip',
    defaultCurrency: input.defaultCurrency.toUpperCase(),
    budgetBase: input.budgetBase ?? null,
    dailyBudgetBase: null,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    createdAt: new Date().toISOString(),
  };
  await db.runAsync(
    `INSERT INTO trips (id, name, kind, default_currency, budget_base, daily_budget_base, start_date, end_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    trip.id,
    trip.name,
    trip.kind,
    trip.defaultCurrency,
    trip.budgetBase,
    trip.dailyBudgetBase,
    trip.startDate,
    trip.endDate,
    trip.createdAt,
  );
  return trip;
}

export async function updateTripName(tripId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('이름을 입력해 주세요.');
  }
  const db = await getDb();
  await db.runAsync('UPDATE trips SET name = ? WHERE id = ?', trimmed, tripId);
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

export async function createDailyLedger(input: {
  year: number;
  month: number;
  name?: string;
  defaultCurrency: string;
  budgetBase?: number | null;
}): Promise<Trip> {
  const db = await getDb();
  const startDate = monthStartIso(input.year, input.month);
  const existing = await findDailyLedgerByStartDate(startDate);
  if (existing) {
    throw new Error(`${formatMonthLabel(input.year, input.month)} 일상이 이미 있습니다.`);
  }

  const trip: Trip = {
    id: Crypto.randomUUID(),
    name: input.name?.trim() || formatMonthLabel(input.year, input.month),
    kind: 'daily',
    defaultCurrency: input.defaultCurrency.toUpperCase(),
    budgetBase: input.budgetBase ?? null,
    dailyBudgetBase: null,
    startDate,
    endDate: monthEndIso(input.year, input.month),
    createdAt: new Date().toISOString(),
  };
  await db.runAsync(
    `INSERT INTO trips (id, name, kind, default_currency, budget_base, daily_budget_base, start_date, end_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    trip.id,
    trip.name,
    trip.kind,
    trip.defaultCurrency,
    trip.budgetBase,
    trip.dailyBudgetBase,
    trip.startDate,
    trip.endDate,
    trip.createdAt,
  );
  return trip;
}

export async function findDailyLedgerByStartDate(startDate: string): Promise<Trip | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    kind: string | null;
    default_currency: string;
    budget_base: number | null;
    daily_budget_base: number | null;
    start_date: string | null;
    end_date: string | null;
    created_at: string;
  }>(`SELECT * FROM trips WHERE kind = 'daily' AND start_date = ?`, startDate);
  return row ? mapTrip(row) : null;
}

async function listLedgerSummaries(kind: 'trip' | 'daily'): Promise<TripSummary[]> {
  const db = await getDb();
  const order = kind === 'daily' ? 't.start_date DESC, t.created_at DESC' : 't.created_at DESC';
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    kind: string | null;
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
    WHERE COALESCE(t.kind, 'trip') = ? AND t.id != ?
    GROUP BY t.id
    ORDER BY ${order}
  `, kind, DAILY_LEDGER_ID);

  return rows.map((row) => ({
    ...mapTrip(row),
    expenseCount: row.expense_count,
    totalBase: row.total_base ?? 0,
  }));
}

export async function listDailyLedgers(): Promise<TripSummary[]> {
  return listLedgerSummaries('daily');
}

export async function listTrips(): Promise<TripSummary[]> {
  return listLedgerSummaries('trip');
}

function mapTrip(row: {
  id: string;
  name: string;
  kind?: string | null;
  default_currency: string;
  budget_base: number | null;
  daily_budget_base: number | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
}): Trip {
  const kind: LedgerKind = row.kind === 'daily' || row.id === DAILY_LEDGER_ID ? 'daily' : 'trip';
  return {
    id: row.id,
    name: row.name,
    kind,
    defaultCurrency: row.default_currency,
    budgetBase: row.budget_base ?? null,
    dailyBudgetBase: row.daily_budget_base ?? null,
    startDate: row.start_date,
    endDate: row.end_date,
    createdAt: row.created_at,
  };
}

export async function getTrip(tripId: string): Promise<Trip | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    kind: string | null;
    default_currency: string;
    budget_base: number | null;
    daily_budget_base: number | null;
    start_date: string | null;
    end_date: string | null;
    created_at: string;
  }>('SELECT * FROM trips WHERE id = ?', tripId);
  if (!row) return null;
  return mapTrip(row);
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
  await backupReceiptToGallery(dest);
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