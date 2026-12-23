import { z } from "zod";

export interface PublicSnapshotMedicine {
  medicine_id: string;
  name: string;
  generic_name: string | null;
  strength: string | null;
  dosage_form: string | null;
  pack_size: string | null;
  category: string | null;
  manufacturer: string | null;
  mrp_inr: number | null;
  availability_status: "in_stock" | "limited_stock" | "out_of_stock";
}

const snapshotItemSchema = z.object({
  medicine_id: z.string().min(1),
  name: z.string().trim().min(1),
  generic_name: z.string().trim().nullable().optional(),
  strength: z.string().trim().nullable().optional(),
  dosage_form: z.string().trim().nullable().optional(),
  pack_size: z.string().trim().nullable().optional(),
  category: z.string().trim().nullable().optional(),
  manufacturer: z.string().trim().nullable().optional(),
  mrp_inr: z.number().nonnegative().nullable().optional(),
  availability_status: z.enum(["in_stock", "limited_stock", "out_of_stock"]),
});

/**
 * Validates and allow-lists raw JSONB snapshot entries so malformed records
 * cannot crash the storefront and unexpected internal fields are stripped.
 */
export function sanitizeSnapshotItems(raw: unknown): PublicSnapshotMedicine[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const out: PublicSnapshotMedicine[] = [];
  for (const entry of raw) {
    const parsed = snapshotItemSchema.safeParse(entry);
    if (!parsed.success) continue;
    out.push({
      medicine_id: parsed.data.medicine_id,
      name: parsed.data.name,
      generic_name: parsed.data.generic_name || null,
      strength: parsed.data.strength || null,
      dosage_form: parsed.data.dosage_form || null,
      pack_size: parsed.data.pack_size || null,
      category: parsed.data.category || null,
      manufacturer: parsed.data.manufacturer || null,
      mrp_inr:
        typeof parsed.data.mrp_inr === "number" && Number.isFinite(parsed.data.mrp_inr)
          ? parsed.data.mrp_inr
          : null,
      availability_status: parsed.data.availability_status,
    });
  }
  return out;
}

/**
 * Builds a WhatsApp general-inquiry link ONLY when the phone number matches
 * a strict Indian mobile or valid E.164 international format. Returns null
 * for landlines, malformed inputs, or ambiguous strings.
 */
export function buildWhatsAppInquiryUrl(
  phone: string | null | undefined,
  pharmacyName: string
): string | null {
  if (!phone) return null;
  const compact = phone.trim().replace(/[\s\-()]/g, "");
  if (!compact) return null;

  let digits: string | null = null;

  // +91 followed by valid 10-digit Indian mobile number
  if (/^\+91[6-9]\d{9}$/.test(compact)) {
    digits = compact.slice(1);
  } else if (/^91[6-9]\d{9}$/.test(compact)) {
    digits = compact;
  } else if (/^0[6-9]\d{9}$/.test(compact)) {
    digits = `91${compact.slice(1)}`;
  } else if (/^[6-9]\d{9}$/.test(compact)) {
    digits = `91${compact}`;
  } else if (!compact.startsWith("+91") && /^\+[1-9]\d{7,14}$/.test(compact)) {
    // General strict E.164 international format (Indian +91 numbers must match mobile rule above)
    digits = compact.slice(1);
  }

  if (!digits) {
    return null;
  }

  const text = encodeURIComponent(
    `Hello ${pharmacyName}, I have a general inquiry from your PharmaSite page.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}
