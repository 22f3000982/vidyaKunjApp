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
  // Of the two-step login, which the app no longer has. Always empty.
  totp: text('totp'), totpNew: text('totp_new'), totpLast: integer('totp_last').notNull().default(0), recovery: text('recovery').notNull().default('[]'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true), createdAt: text('created_at').notNull().default(now),
}, t => [uniqueIndex('staff_email').on(t.email), uniqueIndex('one_owner').on(t.role).where(sql`role = 'owner'`)])

export const students = sqliteTable('students', {
  id: pk(), /** The student's one number, on OMR sheets too. Never given twice. */ roll: integer('roll').notNull(), booklet: text('booklet'), name: text('name').notNull(), father: text('father').notNull(), mother: text('mother').notNull().default(''),
  dob: text('dob').notNull(), mobile: text('mobile').notNull(), mobile2: text('mobile2').notNull().default(''), email: text('email'),
  aadhaarEnc: text('aadhaar_enc'), aadhaarHash: text('aadhaar_hash'), address: text('address').notNull().default(''), school: text('school').notNull().default(''),
  active: integer('active', { mode: 'boolean' }).notNull().default(true), leftOn: text('left_on'), createdAt: text('created_at').notNull().default(now),
  /** How the names sound, for searching (names.ts). */ sound: text('sound'),
}, t => [index('student_mobile').on(t.mobile), index('student_dob').on(t.dob), uniqueIndex('student_email').on(t.email), uniqueIndex('student_aadhaar').on(t.aadhaarHash), uniqueIndex('student_roll').on(t.roll), uniqueIndex('student_booklet').on(t.booklet), index('student_name').on(t.name)])

/** One row that never ends. Batches start and finish on their own days, so the app has no yearly switch; the year shown to people comes from the date. */
export const academicSessions = sqliteTable('academic_sessions', {
  id: pk(), name: text('name').notNull(), startsOn: text('starts_on').notNull(), endsOn: text('ends_on').notNull(), current: integer('current', { mode: 'boolean' }).notNull().default(false),
}, t => [uniqueIndex('session_name').on(t.name)])

export const batches = sqliteTable('batches', {
  id: pk(), sessionId: integer('session_id').notNull().references(() => academicSessions.id), code: text('code').notNull(), className: text('class_name').notNull().default(''),
  seats: integer('seats').notNull(), active: integer('active', { mode: 'boolean' }).notNull().default(true), /** The day the whole batch was finished. Its students became inactive on that day. */ finishedOn: text('finished_on'),
  // A finished batch gives its name free, so next year's batch can be called the same.
}, t => [uniqueIndex('batch_code').on(t.sessionId, t.code).where(sql`active = 1`)])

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
}, t => [index('charge_student').on(t.studentId), uniqueIndex('charge_month').on(t.studentId, t.month).where(sql`kind = 'month'`),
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

/* ---- money that goes out ---- */
/** What a teacher should get for a month. `amount` stays empty until the lectures are written. `extra` is a bonus, or a cut below zero. */
export const salaries = sqliteTable('salaries', {
  staffId: integer('staff_id').notNull().references(() => staff.id), month: text('month').notNull(), type: text('type', { enum: ['month', 'lecture'] }).notNull(), rate: integer('rate').notNull(), lectures: integer('lectures'),
  amount: integer('amount'), extra: integer('extra').notNull().default(0), note: text('note').notNull().default(''),
}, t => [primaryKey({ columns: [t.staffId, t.month] }), check('salary_sums', sql`amount is null or (amount >= 0 and amount + extra >= 0)`)])
/** Expenses and salary payments. Like payments, a row is cancelled, never changed or deleted (migration 0009). */
export const spends = sqliteTable('spends', {
  id: pk(), kind: text('kind', { enum: ['expense', 'salary'] }).notNull(), spentOn: text('spent_on').notNull(), category: text('category').notNull().default(''), teacherId: integer('teacher_id').references(() => staff.id), month: text('month'),
  amount: integer('amount').notNull(), method: text('method', { enum: ['cash', 'qr', 'bank'] }).notNull(), note: text('note').notNull().default(''), token: text('token').notNull(), staffId: integer('staff_id').notNull().references(() => staff.id), createdAt: text('created_at').notNull().default(now),
  cancelledAt: text('cancelled_at'), cancelledBy: integer('cancelled_by').references(() => staff.id), cancelReason: text('cancel_reason').notNull().default(''),
}, t => [index('spend_day').on(t.spentOn), index('spend_teacher').on(t.teacherId, t.month), uniqueIndex('spend_token').on(t.token), check('spend_right', sql`amount > 0 and (kind = 'expense') = (teacher_id is null) and (kind = 'expense') = (month is null)`)])

/** The evening count of the cash box. A count is never changed: counting again adds a new line, and the newest one of a day holds.
 *  `total` is all cash up to that day as the app knew it then, so entries made later for an old day show up in the next count. */
export const cashCounts = sqliteTable('cash_counts', {
  id: pk(), day: text('day').notNull(), opening: integer('opening').notNull(), expected: integer('expected').notNull(), counted: integer('counted').notNull(), handed: integer('handed').notNull().default(0), total: integer('total').notNull(), note: text('note').notNull().default(''),
  staffId: integer('staff_id').notNull().references(() => staff.id), createdAt: text('created_at').notNull().default(now),
}, t => [index('cash_day').on(t.day), check('cash_sums', sql`counted >= 0 and handed >= 0 and handed <= counted`)])

/* ---- tests. Marks are kept in hundredths (45.5 is 4550), so adding them never goes wrong. ---- */
/** The last four numbers are worked out when a test is published, so lists stay quick. */
export const tests = sqliteTable('tests', {
  id: pk(), sessionId: integer('session_id').notNull().references(() => academicSessions.id), name: text('name').notNull(), heldOn: text('held_on').notNull(), staffId: integer('staff_id').notNull().references(() => staff.id),
  publishedAt: text('published_at'), outOf: integer('out_of').notNull(), takers: integer('takers'), average: integer('average'), highest: integer('highest'), createdAt: text('created_at').notNull().default(now),
  /** The OMR app's own number for this test, so sending it again changes the same one. */ omrId: text('omr_id'), /** Its name there when it was last sent. A changed name brings a new batch, date and subject. */ omrTitle: text('omr_title'),
}, t => [index('test_day').on(t.heldOn), uniqueIndex('test_omr').on(t.omrId)])
export const testBatches = sqliteTable('test_batches', {
  testId: integer('test_id').notNull().references(() => tests.id), batchId: integer('batch_id').notNull().references(() => batches.id),
}, t => [primaryKey({ columns: [t.testId, t.batchId] }), index('test_batch').on(t.batchId)])
export const papers = sqliteTable('papers', {
  id: pk(), testId: integer('test_id').notNull().references(() => tests.id), subject: text('subject').notNull(), outOf: integer('out_of').notNull(),
}, t => [index('paper_test').on(t.testId)])
/** No row: not filled yet. Empty marks: absent. */
export const marks = sqliteTable('marks', {
  paperId: integer('paper_id').notNull().references(() => papers.id), studentId: integer('student_id').notNull().references(() => students.id), marks: integer('marks'),
}, t => [primaryKey({ columns: [t.paperId, t.studentId] }), index('mark_student').on(t.studentId)])
/** Total and rank of each student in a published test. Made again whenever its marks change. */
export const results = sqliteTable('results', {
  testId: integer('test_id').notNull().references(() => tests.id), studentId: integer('student_id').notNull().references(() => students.id), marks: integer('marks'), rank: integer('rank'),
}, t => [primaryKey({ columns: [t.testId, t.studentId] }), index('result_student').on(t.studentId), index('result_rank').on(t.testId, t.rank)])

/** Every sheet the OMR app has sent. `ask` waits for a person; `out` was left out by one. */
export const omrSheets = sqliteTable('omr_sheets', {
  testId: integer('test_id').notNull().references(() => tests.id), key: text('key').notNull(), roll: integer('roll'), name: text('name').notNull(), marks: integer('marks').notNull(), studentId: integer('student_id').references(() => students.id),
  state: text('state', { enum: ['ok', 'ask', 'out'] }).notNull(), why: text('why').notNull(), hand: integer('hand', { mode: 'boolean' }).notNull(),
}, t => [primaryKey({ columns: [t.testId, t.key] })])

/** Other ways a student's name has been written on OMR sheets, confirmed by a person. */
export const omrNames = sqliteTable('omr_names', {
  key: text('key').notNull(), studentId: integer('student_id').notNull().references(() => students.id),
}, t => [primaryKey({ columns: [t.studentId, t.key] })])

/** One class in the week. Day 1 is Monday. The teacher is whoever teaches this subject in the batch. */
export const lessons = sqliteTable('lessons', {
  id: pk(), batchId: integer('batch_id').notNull().references(() => batches.id), day: integer('day').notNull(), startsAt: text('starts_at').notNull(), endsAt: text('ends_at').notNull(), subject: text('subject').notNull(), room: text('room').notNull().default(''),
}, t => [index('lesson_batch').on(t.batchId), index('lesson_day').on(t.day)])

/* ---- notes, notices, discipline ---- */
/** A link to a file on Drive or a video on YouTube, for some batches. */
export const materials = sqliteTable('materials', {
  id: pk(), title: text('title').notNull(), subject: text('subject').notNull(), url: text('url').notNull(), staffId: integer('staff_id').notNull().references(() => staff.id), createdAt: text('created_at').notNull().default(now),
})
export const materialBatches = sqliteTable('material_batches', { materialId: integer('material_id').notNull().references(() => materials.id), batchId: integer('batch_id').notNull().references(() => batches.id) }, t => [primaryKey({ columns: [t.materialId, t.batchId] }), index('material_batch').on(t.batchId)])
/** With no batch, a notice is for everyone. */
export const notices = sqliteTable('notices', { id: pk(), title: text('title').notNull(), body: text('body').notNull(), staffId: integer('staff_id').notNull().references(() => staff.id), createdAt: text('created_at').notNull().default(now) })
export const noticeBatches = sqliteTable('notice_batches', { noticeId: integer('notice_id').notNull().references(() => notices.id), batchId: integer('batch_id').notNull().references(() => batches.id) }, t => [primaryKey({ columns: [t.noticeId, t.batchId] })])
/** Kept for ever. A wrong one is marked `wrong`, and the student stops seeing it. */
export const incidents = sqliteTable('incidents', {
  id: pk(), studentId: integer('student_id').notNull().references(() => students.id), happenedOn: text('happened_on').notNull(), category: text('category').notNull(), body: text('body').notNull(), action: text('action').notNull(), staffId: integer('staff_id').notNull().references(() => staff.id), createdAt: text('created_at').notNull().default(now),
  state: text('state', { enum: ['open', 'settled', 'wrong'] }).notNull().default('open'), closedAt: text('closed_at'), closedBy: integer('closed_by').references(() => staff.id), closeNote: text('close_note').notNull().default(''),
}, t => [index('incident_student').on(t.studentId)])

/* ---- tests given on the phone. Times are milliseconds; plus and minus are hundredths of a mark. ---- */
export const quizzes = sqliteTable('quizzes', {
  testId: integer('test_id').primaryKey().references(() => tests.id), minutes: integer('minutes').notNull(), plus: integer('plus').notNull(), minus: integer('minus').notNull(), opensAt: integer('opens_at').notNull(), closesAt: integer('closes_at').notNull(),
})
export const questions = sqliteTable('questions', {
  id: pk(), testId: integer('test_id').notNull().references(() => tests.id), pos: integer('pos').notNull(), body: text('body').notNull(), options: text('options').notNull(), answer: integer('answer').notNull(),
}, t => [index('question_test').on(t.testId)])
/** `answers` is {"question id": option number}. */
export const attempts = sqliteTable('attempts', {
  testId: integer('test_id').notNull().references(() => tests.id), studentId: integer('student_id').notNull().references(() => students.id), startedAt: integer('started_at').notNull(), answers: text('answers').notNull().default('{}'), submittedAt: integer('submitted_at'),
}, t => [primaryKey({ columns: [t.testId, t.studentId] })])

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
