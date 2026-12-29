import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const submissions = pgTable(
  'submissions',
  {
    id: text('id').primaryKey(),
    headerBranch: text('header_branch').notNull().default(''),
    headerArea: text('header_area').notNull().default(''),
    headerCommittee: text('header_committee').notNull().default(''),
    firstName: text('first_name').notNull(),
    fatherName: text('father_name').notNull(),
    grandfatherName: text('grandfather_name').notNull(),
    greatGrandfatherName: text('great_grandfather_name').notNull(),
    nationalIdNumber: text('national_id_number').notNull(),
    birthDate: text('birth_date').notNull(),
    mobileNumber: text('mobile_number').notNull(),
    mobileHash: text('mobile_hash').notNull().unique(),
    gender: text('gender').notNull(),
    maritalStatus: text('marital_status').notNull(),
    familyMembersCount: text('family_members_count').notNull().default(''),
    educationLevel: text('education_level').notNull().default(''),
    diplomaDuration: text('diploma_duration').notNull().default(''),
    universityInstitute: text('university_institute').notNull().default(''),
    college: text('college').notNull().default(''),
    department: text('department').notNull().default(''),
    stage: text('stage').notNull().default(''),
    school: text('school').notNull().default(''),
    city: text('city').notNull(),
    district: text('district').notNull(),
    subdistrict: text('subdistrict').notNull().default(''),
    neighborhoodVillage: text('neighborhood_village').notNull().default(''),
    secretariatOffice: text('secretariat_office').notNull().default(''),
    branch: text('branch').notNull(),
    area: text('area').notNull(),
    representativeCommittee: text('representative_committee').notNull().default(''),
    hasPartyBackground: text('has_party_background').notNull(),
    partyBackgroundDetails: text('party_background_details').notNull().default(''),
    hasVoterCard: text('has_voter_card').notNull(),
    partyIdCode: text('party_id_code').notNull().default(''),
    notes: text('notes').notNull().default(''),
    idPhotoCount: integer('id_photo_count').notNull().default(0),
    hasPersonalPhoto: boolean('has_personal_photo').notNull().default(false),
    status: text('status').notNull().default('new'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('submissions_created_at_idx').on(table.createdAt)]
);

export const submissionAttachments = pgTable(
  'submission_attachments',
  {
    id: text('id').primaryKey(),
    submissionId: text('submission_id')
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    dataUrl: text('data_url').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('submission_attachments_submission_id_idx').on(table.submissionId)]
);

export const phoneLocks = pgTable('phone_locks', {
  mobileHash: text('mobile_hash').primaryKey(),
  submissionId: text('submission_id').notNull(),
  source: text('source').notNull().default('cloudsql'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const submissionsRelations = relations(submissions, ({ many }) => ({
  attachments: many(submissionAttachments),
}));

export const submissionAttachmentsRelations = relations(submissionAttachments, ({ one }) => ({
  submission: one(submissions, {
    fields: [submissionAttachments.submissionId],
    references: [submissions.id],
  }),
}));
