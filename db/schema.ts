import { integer, sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";

export const splits = sqliteTable("splits", {
  id: text("id").primaryKey(),
  hostHash: text("host_hash").notNull(),
  items: text("items").notNull(),
  billName: text("bill_name").notNull().default(""),
  expected: integer("expected").notNull(),
  revision: integer("revision").notNull().default(0),
  createdAt: integer("created_at").notNull(),
}, (table) => [index("idx_splits_host_created").on(table.hostHash, table.createdAt)]);

export const participants = sqliteTable("participants", {
  id: text("id").primaryKey(),
  roomId: text("room_id").notNull().references(() => splits.id, { onDelete: "cascade" }),
  ownerHash: text("owner_hash").notNull(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull(),
  editCodeHash: text("edit_code_hash"),
  selections: text("selections").notNull().default("[]"),
  done: integer("done").notNull().default(0),
  revision: integer("revision").notNull().default(0),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("idx_participants_room_owner").on(table.roomId, table.ownerHash),
  uniqueIndex("idx_participants_room_name").on(table.roomId, table.nameKey),
]);

export const splitDevices = sqliteTable("split_devices", {
  roomId: text("room_id").notNull().references(() => splits.id, { onDelete: "cascade" }),
  deviceHash: text("device_hash").notNull(),
  participantId: text("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
}, (table) => [uniqueIndex("idx_split_devices_room_device").on(table.roomId, table.deviceHash)]);
