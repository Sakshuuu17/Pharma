export type PharmacyAdminRole = "owner" | "manager" | "staff";

export type VerificationStatus =
  | "unverified"
  | "pending_review"
  | "verified"
  | "rejected";

export type StockAvailabilityStatus =
  | "in_stock"
  | "limited_stock"
  | "out_of_stock";

export type PublicationStatus = "draft" | "published" | "archived";

/**
 * Reusable contract representing the three distinct lifecycle states:
 * - entered: supplied by an authorized administrator
 * - verified: checked against supporting documentation
 * - published: explicitly approved for public display
 */
export type DisclosureState = "entered" | "verified" | "published";

export interface Pharmacy {
  id: string;
  slug: string;
  name: string;
  legal_name: string | null;
  tagline: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  district: string | null;
  state: string;
  postal_code: string | null;
  opening_hours: Record<string, string>;
  brand_color_hex: string;
  logo_storage_path: string | null;
  drug_licence_number: string | null;
  licence_type: string | null;
  licence_issued_at: string | null;
  licence_expires_at: string | null;
  licence_issuing_authority: string | null;
  licence_document_path: string | null;
  licence_verification_status: VerificationStatus;
  licence_verified_at: string | null;
  licence_is_published: boolean;
  regulatory_profile: Record<string, unknown>;
  is_active: boolean;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PharmacyAdmin {
  id: string;
  pharmacy_id: string;
  user_id: string;
  role: PharmacyAdminRole;
  display_name: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Pharmacist {
  id: string;
  pharmacy_id: string;
  full_name: string;
  registration_number: string;
  qualification: string | null;
  state_council: string;
  registration_valid_until: string | null;
  role_title: string | null;
  duty_hours: string | null;
  is_primary: boolean;
  is_active: boolean;
  photo_storage_path: string | null;
  document_storage_path: string | null;
  verification_status: VerificationStatus;
  verified_at: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Medicine {
  id: string;
  pharmacy_id: string;
  name: string;
  generic_name: string | null;
  manufacturer: string | null;
  dosage_form: string | null;
  strength: string | null;
  pack_size: string | null;
  category: string | null;
  description: string | null;
  sku: string | null;
  schedule_tag: string | null;
  availability_status: StockAvailabilityStatus;
  quantity_note: string | null;
  reorder_threshold: number | null;
  mrp_inr: number | null;
  last_restocked_at: string | null;
  is_active: boolean;
  verification_status: VerificationStatus;
  verified_at: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MedicineBatch {
  id: string;
  pharmacy_id: string;
  medicine_id: string;
  batch_number: string;
  expiry_date: string | null;
  quantity: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StockPublication {
  id: string;
  pharmacy_id: string;
  title: string;
  summary: string | null;
  status: PublicationStatus;
  item_count: number;
  snapshot_data: unknown[];
  disclosure_metadata: Record<string, unknown>;
  effective_from: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  pharmacy_id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
