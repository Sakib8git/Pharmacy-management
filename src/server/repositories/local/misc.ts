import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { DbHandle } from "@/server/db/client";
import * as t from "@/server/db/schema";
import type { ActivityLog, Expense, Settings } from "@/types/domain";
import type { ActivityRepository, CounterRepository, ExpenseRepository, SettingsRepository } from "../types";
import { likeTerm, newId, paginate } from "./util";

export function expenseRepo({ db }: DbHandle): ExpenseRepository {
  return {
    async findById(id) {
      return (db.select().from(t.expenses).where(eq(t.expenses.id, id)).get() as Expense) ?? null;
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const conds = [];
      if (q.fromKey) conds.push(gte(t.expenses.date, q.fromKey));
      if (q.toKey) conds.push(lte(t.expenses.date, q.toKey));
      if (q.category) conds.push(eq(t.expenses.category, q.category));
      const where = conds.length ? and(...conds) : undefined;
      const agg = db
        .select({ n: sql<number>`count(*)`, sum: sql<number>`coalesce(sum(${t.expenses.amount}), 0)` })
        .from(t.expenses)
        .where(where)
        .get();
      const items = db
        .select()
        .from(t.expenses)
        .where(where)
        .orderBy(desc(t.expenses.date), desc(t.expenses.createdAt))
        .limit(limit)
        .offset(offset)
        .all() as Expense[];
      return { items, total: agg?.n ?? 0, sum: agg?.sum ?? 0, page, pageSize };
    },
    async listByDate(fromKey, toKey) {
      return db
        .select()
        .from(t.expenses)
        .where(and(gte(t.expenses.date, fromKey), lte(t.expenses.date, toKey)))
        .orderBy(t.expenses.date)
        .all() as Expense[];
    },
    async create(data) {
      return db.insert(t.expenses).values({ ...data, id: newId() }).returning().get() as Expense;
    },
    async update(id, data) {
      return db.update(t.expenses).set(data).where(eq(t.expenses.id, id)).returning().get() as Expense;
    },
    async delete(id) {
      db.delete(t.expenses).where(eq(t.expenses.id, id)).run();
    },
  };
}

export function activityRepo({ db }: DbHandle): ActivityRepository {
  return {
    async create(data) {
      const values = { ...data, id: newId() } as typeof t.activityLogs.$inferInsert;
      if (!data.createdAt) delete values.createdAt;
      db.insert(t.activityLogs).values(values).run();
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const conds = [];
      if (q.entityType) conds.push(eq(t.activityLogs.entityType, q.entityType));
      if (q.search?.trim()) {
        const term = likeTerm(q.search);
        conds.push(sql`(${t.activityLogs.description} LIKE ${term} ESCAPE '\\' OR ${t.activityLogs.userName} LIKE ${term} ESCAPE '\\')`);
      }
      const where = conds.length ? and(...conds) : undefined;
      const total = db.select({ n: sql<number>`count(*)` }).from(t.activityLogs).where(where).get()?.n ?? 0;
      const items = db
        .select()
        .from(t.activityLogs)
        .where(where)
        .orderBy(desc(t.activityLogs.createdAt))
        .limit(limit)
        .offset(offset)
        .all() as ActivityLog[];
      return { items, total, page, pageSize };
    },
    async recent(limit) {
      return db.select().from(t.activityLogs).orderBy(desc(t.activityLogs.createdAt)).limit(limit).all() as ActivityLog[];
    },
  };
}

export function settingsRepo({ db }: DbHandle): SettingsRepository {
  return {
    async get(branchId) {
      const row = db.select().from(t.settings).where(eq(t.settings.branchId, branchId)).get();
      return (row?.data as Partial<Settings>) ?? null;
    },
    async save(branchId, settings) {
      db.insert(t.settings)
        .values({ branchId, data: settings })
        .onConflictDoUpdate({ target: t.settings.branchId, set: { data: settings, updatedAt: new Date().toISOString() } })
        .run();
    },
  };
}

export function counterRepo({ db }: DbHandle): CounterRepository {
  return {
    async next(key) {
      const row = db
        .insert(t.counters)
        .values({ key, value: 1 })
        .onConflictDoUpdate({ target: t.counters.key, set: { value: sql`${t.counters.value} + 1` } })
        .returning()
        .get();
      return row.value;
    },
  };
}
