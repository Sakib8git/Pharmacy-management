import type { Document } from "mongodb";
import type { ActivityLog, Expense, Settings } from "@/types/domain";
import type { ActivityRepository, CounterRepository, ExpenseRepository, SettingsRepository } from "../types";
import { COLLECTIONS as C, col, contains, fromDoc, fromDocs, newId, nowISO, nullify, paginate, so, stripUndefined, type Doc, type MongoCtx } from "./util";

export function expenseRepo(ctx: MongoCtx): ExpenseRepository {
  const expenses = col(ctx, C.expenses);
  return {
    async findById(id) {
      return fromDoc<Expense>(await expenses.findOne({ _id: id }, so(ctx)));
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const match: Document = {};
      const date: Document = {};
      if (q.fromKey) date.$gte = q.fromKey;
      if (q.toKey) date.$lte = q.toKey;
      if (Object.keys(date).length) match.date = date;
      if (q.category) match.category = q.category;
      const [agg] = await expenses
        .aggregate<{ n: number; sum: number }>([{ $match: match }, { $group: { _id: null, n: { $sum: 1 }, sum: { $sum: "$amount" } } }], so(ctx))
        .toArray();
      const rows = await expenses.find(match, so(ctx)).sort({ date: -1, createdAt: -1 }).skip(offset).limit(limit).toArray();
      return { items: fromDocs<Expense>(rows), total: agg?.n ?? 0, sum: agg?.sum ?? 0, page, pageSize };
    },
    async listByDate(fromKey, toKey) {
      return fromDocs<Expense>(await expenses.find({ date: { $gte: fromKey, $lte: toKey } }, so(ctx)).sort({ date: 1 }).toArray());
    },
    async create(data) {
      const doc = nullify({ ...data, _id: newId(), createdAt: nowISO() } as Doc, ["description"]);
      await expenses.insertOne(doc, so(ctx));
      return fromDoc<Expense>(doc)!;
    },
    async update(id, data) {
      const row = await expenses.findOneAndUpdate({ _id: id }, { $set: stripUndefined({ ...data }) }, { ...so(ctx), returnDocument: "after" });
      return fromDoc<Expense>(row) as Expense;
    },
    async delete(id) {
      await expenses.deleteOne({ _id: id }, so(ctx));
    },
  };
}

export function activityRepo(ctx: MongoCtx): ActivityRepository {
  const activity = col(ctx, C.activity);
  return {
    async create(data) {
      const doc = nullify({ ...data, _id: newId(), createdAt: data.createdAt || nowISO() } as Doc, ["entityId", "userId"]);
      await activity.insertOne(doc, so(ctx));
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const match: Document = {};
      if (q.entityType) match.entityType = q.entityType;
      if (q.search?.trim()) {
        const rx = contains(q.search);
        match.$or = [{ description: rx }, { userName: rx }];
      }
      const total = await activity.countDocuments(match, so(ctx));
      const rows = await activity.find(match, so(ctx)).sort({ createdAt: -1 }).skip(offset).limit(limit).toArray();
      return { items: fromDocs<ActivityLog>(rows), total, page, pageSize };
    },
    async recent(limit) {
      return fromDocs<ActivityLog>(await activity.find({}, so(ctx)).sort({ createdAt: -1 }).limit(limit).toArray());
    },
  };
}

export function settingsRepo(ctx: MongoCtx): SettingsRepository {
  const settings = col(ctx, C.settings);
  return {
    async get(branchId) {
      const row = await settings.findOne({ _id: branchId }, so(ctx));
      return (row?.data as Partial<Settings> | undefined) ?? null;
    },
    async save(branchId, data) {
      // One document per branch.
      await settings.updateOne({ _id: branchId }, { $set: { data, updatedAt: nowISO() } }, { ...so(ctx), upsert: true });
    },
  };
}

export function counterRepo(ctx: MongoCtx): CounterRepository {
  const counters = col(ctx, C.counters);
  return {
    async next(key) {
      const row = await counters.findOneAndUpdate({ _id: key }, { $inc: { value: 1 } }, { ...so(ctx), upsert: true, returnDocument: "after" });
      return Number(row?.value);
    },
  };
}
