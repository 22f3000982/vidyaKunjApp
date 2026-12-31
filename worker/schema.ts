import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const now = sql`(strftime('%Y-%m-%dT%H:%M:%SZ','now'))`
const pk = () => integer('id').primaryKey({ autoIncrement: true })

/** Owner, admins and teachers. */
export const staff = sqliteTable('staff', {
  id: pk(), role: text('role', { enum: ['owner', 'admin', 'teacher'] }).notNull(), name: text('name').notNull(), email: text('email').notNull(),
  mobile: text('mobile').notNull().default(''), subjects: text('subjects').notNull().default(''),
  payType: text('pay_type', { enum: ['month', 'lecture'] }).notNull().default('month'), payAmount: integer('pay_amount').notNull().default(0),
  salt: text('salt').notNull(), passHash: text('pass_hash').notNull(), mustChange: integer('must_change', { mode: 'boolean' }).notNull().default(true),
  active: integer('active', { mode: 'boolean' }).notNull().default(true), createdAt: text('created_at').notNull().default(now),
}, t => [uniqueIndex('staff_email').on(t.email), uniqueIndex('one_owner').on(t.role).where(sql`role = 'owner'`)])

export const students = sqliteTable('students', {
  id: pk(), booklet: text('booklet'), name: text('name').notNull(), father: text('father').notNull(), mother: text('mother').notNull().default(''),
  dob: text('dob').notNull(), mobile: text('mobile').notNull(), mobile2: text('mobile2').notNull().default(''), email: text('email'),
  aadhaarEnc: text('aadhaar_enc'), aadhaarHash: text('aadhaar_hash'), address: text('address').notNull().default(''), school: text('school').notNull().default(''),
  active: integer('active', { mode: 'boolean' }).notNull().default(true), leftOn: text('left_on'), createdAt: text('created_at').notNull().default(now),
}, t => [uniqueIndex('student_email').on(t.email), uniqueIndex('student_aadhaar').on(t.aadhaarHash), uniqueIndex('student_booklet').on(t.booklet), index('student_name').on(t.name)])

export const academicSessions = sqliteTable('academic_sessions', {
  id: pk(), name: text('name').notNull(), startsOn: text('starts_on').notNull(), endsOn: text('ends_on').notNull(), current: integer('current', { mode: 'boolean' }).notNull().default(false),
}, t => [uniqueIndex('session_name').on(t.name)])

export const batches = sqliteTable('batches', {
  id: pk(), sessionId: integer('session_id').notNull().references(() => academicSessions.id), code: text('code').notNull(), className: text('class_name').notNull().default(''),
  seats: integer('seats').notNull(), active: integer('active', { mode: 'boolean' }).notNull().default(true),
}, t => [uniqueIndex('batch_code').on(t.sessionId, t.code)])

export const batchSubjects = sqliteTable('batch_subjects', {
  batchId: integer('batch_id').notNull().references(() => batches.id), subject: text('subject').notNull(), teacherId: integer('teacher_id').references(() => staff.id),
}, t => [primaryKey({ columns: [t.batchId, t.subject] }), index('subject_teacher').on(t.teacherId)])

/** One row for each time a student is in a batch. Old rows are closed, never deleted. */
export const enrolments = sqliteTable('enrolments', {
  id: pk(), studentId: integer('student_id').notNull().references(() => students.id), batchId: integer('batch_id').notNull().references(() => batches.id),
  startOn: text('start_on').notNull(), endOn: text('end_on'),
}, t => [index('enrol_student').on(t.studentId), index('enrol_batch').on(t.batchId), uniqueIndex('enrol_open').on(t.studentId, t.batchId).where(sql`end_on is null`)])

/** The fee agreed for this student. `feeFrom` is the first month the app counts, such as 2026-12. */
export const feePlans = sqliteTable('fee_plans', {
  id: pk(), studentId: integer('student_id').notNull().references(() => students.id), sessionId: integer('session_id').notNull().references(() => academicSessions.id),
  type: text('type', { enum: ['month', 'year'] }).notNull(), amount: integer('amount').notNull(), firstMonth: integer('first_month').notNull(),
  admission: integer('admission').notNull(), test: integer('test').notNull(), startOn: text('start_on').notNull(), feeFrom: text('fee_from').notNull().default(''),
}, t => [uniqueIndex('fee_student_session').on(t.studentId, t.sessionId)])

/** A new monthly fee from some month on. Older months keep the old fee. */
export const feeChanges = sqliteTable('fee_changes', {
  planId: integer('plan_id').notNull().references(() => feePlans.id), fromMonth: text('from_month').notNull(), amount: integer('amount').notNull(),
}, t => [primaryKey({ columns: [t.planId, t.fromMonth] })])

/** One row for each thing a student has to pay. `paid` is kept right by triggers in the database (migration 0003). */
export const charges = sqliteTable('charges', {
  id: pk(), studentId: integer('student_id').notNull().references(() => students.id), sessionId: integer('session_id').notNull().references(() => academicSessions.id),
  kind: text('kind', { enum: ['month', 'part', 'admission', 'test', 'old', 'other'] }).notNull(), month: text('month'), title: text('title').notNull().default(''), dueOn: text('due_on').notNull(),
  amount: integer('amount').notNull(), waived: integer('waived').notNull().default(0), paid: integer('paid').notNull().default(0), reason: text('reason').notNull().default(''),
}, t => [index('charge_student').on(t.studentId), uniqueIndex('charge_month').on(t.studentId, t.month).where(sql`kind = 'month'`), uniqueIndex('charge_once').on(t.studentId, t.sessionId, t.kind).where(sql`kind in ('admission', 'test')`),
  index('charge_open').on(t.dueOn, t.studentId).where(sql`amount > waived + paid`), check('charge_sums', sql`amount >= 0 and waived >= 0 and paid >= 0 and waived + paid <= amount`)])

/** Money taken. A refund is a row below zero that points at the first payment. Rows are cancelled, never changed or deleted. */
export const payments = sqliteTable('payments', {
  id: pk(), studentId: integer('student_id').notNull().references(() => students.id), paidOn: text('paid_on').notNull(), method: text('method', { enum: ['cash', 'qr'] }).notNull(), amount: integer('amount').notNull(),
  receipt: integer('receipt'), book: text('book'), batch: text('batch').notNull().default(''), note: text('note').notNull().default(''), refundOf: integer('refund_of'), imported: integer('imported', { mode: 'boolean' }).notNull().default(false),
  token: text('token').notNull(), staffId: integer('staff_id').notNull().references(() => staff.id), createdAt: text('created_at').notNull().default(now),
  cancelledAt: text('cancelled_at'), cancelledBy: integer('cancelled_by').references(() => staff.id), cancelReason: text('cancel_reason').notNull().default(''),
}, t => [index('pay_student').on(t.studentId), index('pay_day').on(t.paidOn), index('pay_book').on(t.book, t.receipt), uniqueIndex('pay_token').on(t.token), uniqueIndex('pay_receipt').on(t.book, t.receipt).where(sql`cancelled_at is null and receipt is not null`)])

export const paymentLines = sqliteTable('payment_lines', {
  paymentId: integer('payment_id').notNull().references(() => payments.id), chargeId: integer('charge_id').notNull().references(() => charges.id), amount: integer('amount').notNull(),
}, t => [primaryKey({ columns: [t.paymentId, t.chargeId] }), index('line_charge').on(t.chargeId)])

/** Small facts about the app itself, such as the last month whose fees were added. */
export const settings = sqliteTable('settings', { key: text('key').primaryKey(), value: text('value').notNull() })

export const files = sqliteTable('files', {
  id: pk(), studentId: integer('student_id').notNull().references(() => students.id), kind: text('kind', { enum: ['photo', 'aadhaar', 'marksheet'] }).notNull(),
  key: text('key').notNull(), mime: text('mime').notNull(), bytes: integer('bytes').notNull(), at: text('at').notNull().default(now),
}, t => [uniqueIndex('file_kind').on(t.studentId, t.kind)])

export const logins = sqliteTable('logins', {
  tokenHash: text('token_hash').primaryKey(), staffId: integer('staff_id').references(() => staff.id), studentId: integer('student_id').references(() => students.id), expiresAt: integer('expires_at').notNull(),
}, t => [index('login_staff').on(t.staffId), index('login_student').on(t.studentId)])

export const loginTries = sqliteTable('login_tries', { key: text('key').primaryKey(), count: integer('count').notNull(), resetAt: integer('reset_at').notNull() })

/** Who changed what. The app has no way to edit or delete these rows. */
export const audit = sqliteTable('audit', {
  id: pk(), at: text('at').notNull().default(now), actor: text('actor').notNull(), action: text('action').notNull(), entity: text('entity').notNull(), entityId: integer('entity_id'), detail: text('detail').notNull().default(''),
}, t => [index('audit_entity').on(t.entity, t.entityId)])
