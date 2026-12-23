import { z } from "zod";

export const pharmacySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/,
    "Slug must be 3–64 characters using lowercase letters, numbers, and hyphens."
  );

export const pharmacyProfileSchema = z.object({
  name: z.string().trim().min(2, "Pharmacy name is required.").max(140),
  legal_name: z.string().trim().max(160).optional().or(z.literal("")),
  tagline: z.string().trim().max(160).optional().or(z.literal("")),
  description: z.string().trim().max(1200).optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(
      /^[+0-9][0-9\s\-()]{6,18}[0-9]$/,
      "Enter a valid phone number (8–20 digits, spaces, +, -, or parentheses)."
    )
    .optional()
    .or(z.literal("")),
  email: z.string().trim().email("Enter a valid email address.").max(160).optional().or(z.literal("")),
  address_line1: z.string().trim().max(200).optional().or(z.literal("")),
  address_line2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  district: z.string().trim().max(100).optional().or(z.literal("")),
  state: z.string().trim().min(2, "State is required.").max(100).default("Uttar Pradesh"),
  postal_code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, "Enter a valid 6-digit Indian PIN code.")
    .optional()
    .or(z.literal("")),
});

export const pharmacyLicenceSchema = z.object({
  drug_licence_number: z.string().trim().min(3, "Licence number is required.").max(80),
  licence_type: z.string().trim().max(80).optional().or(z.literal("")),
  licence_issued_at: z.string().date().optional().or(z.literal("")),
  licence_expires_at: z.string().date().optional().or(z.literal("")),
  licence_issuing_authority: z.string().trim().max(160).optional().or(z.literal("")),
  licence_is_published: z.boolean().default(false),
});

export const pharmacistSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required.").max(120),
  registration_number: z.string().trim().min(2, "Registration number is required.").max(80),
  qualification: z.string().trim().max(80).optional().or(z.literal("")),
  state_council: z.string().trim().min(2).max(140).default("Uttar Pradesh Pharmacy Council"),
  registration_valid_until: z.string().date().optional().or(z.literal("")),
  role_title: z.string().trim().max(80).optional().or(z.literal("")),
  duty_hours: z.string().trim().max(100).optional().or(z.literal("")),
  is_primary: z.boolean().default(false),
  is_published: z.boolean().default(false),
});

export const medicineSchema = z.object({
  name: z.string().trim().min(2, "Medicine name is required.").max(160),
  generic_name: z.string().trim().max(160).optional().or(z.literal("")),
  manufacturer: z.string().trim().max(140).optional().or(z.literal("")),
  dosage_form: z.string().trim().max(60).optional().or(z.literal("")),
  strength: z.string().trim().max(60).optional().or(z.literal("")),
  pack_size: z.string().trim().max(60).optional().or(z.literal("")),
  category: z.string().trim().max(80).optional().or(z.literal("")),
  description: z.string().trim().max(800).optional().or(z.literal("")),
  sku: z.string().trim().max(64).optional().or(z.literal("")),
  schedule_tag: z.string().trim().max(40).optional().or(z.literal("")),
  availability_status: z
    .enum(["in_stock", "limited_stock", "out_of_stock"])
    .default("in_stock"),
  quantity_note: z.string().trim().max(120).optional().or(z.literal("")),
  reorder_threshold: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().int("Reorder threshold must be a whole number.").nonnegative("Reorder threshold cannot be negative.").optional()
  ),
  mrp_inr: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().nonnegative("MRP cannot be negative.").optional()
  ),
});

export const medicineBatchSchema = z.object({
  batch_number: z.string().trim().min(1, "Batch number is required.").max(80),
  expiry_date: z.string().date().optional().or(z.literal("")),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number.")
    .nonnegative("Quantity cannot be negative."),
});

export const stockPublicationSchema = z.object({
  title: z.string().trim().min(3, "Publication title is required.").max(140),
  summary: z.string().trim().max(600).optional().or(z.literal("")),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
});

export type PharmacyProfileInput = z.infer<typeof pharmacyProfileSchema>;
export type PharmacyLicenceInput = z.infer<typeof pharmacyLicenceSchema>;
export type PharmacistInput = z.infer<typeof pharmacistSchema>;
export type MedicineInput = z.infer<typeof medicineSchema>;
export type StockPublicationInput = z.infer<typeof stockPublicationSchema>;
