export type LicenceExpiryStatus =
  | "missing"
  | "expired"
  | "expiring_soon"
  | "active";

export interface LicenceExpiryState {
  status: LicenceExpiryStatus;
  daysRemaining: number | null;
  label: string;
}

const EXPIRING_SOON_DAYS = 60;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Computes date-based expiry state for display purposes only.
 * Does NOT imply legal validity or government verification.
 */
export function getLicenceExpiryState(
  expiresAt: string | null | undefined,
  referenceDate: Date = new Date()
): LicenceExpiryState {
  if (!expiresAt) {
    return {
      status: "missing",
      daysRemaining: null,
      label: "No expiry date recorded",
    };
  }

  const expiry = new Date(`${expiresAt}T00:00:00Z`);
  if (Number.isNaN(expiry.getTime())) {
    return {
      status: "missing",
      daysRemaining: null,
      label: "Invalid expiry date",
    };
  }

  const todayUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );
  const diffDays = Math.floor((expiry.getTime() - todayUtc) / MS_PER_DAY);

  if (diffDays < 0) {
    return {
      status: "expired",
      daysRemaining: diffDays,
      label: `Expired ${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? "" : "s"} ago`,
    };
  }

  if (diffDays === 0) {
    return {
      status: "expiring_soon",
      daysRemaining: 0,
      label: "Expires today",
    };
  }

  if (diffDays <= EXPIRING_SOON_DAYS) {
    return {
      status: "expiring_soon",
      daysRemaining: diffDays,
      label: `Expires in ${diffDays} day${diffDays === 1 ? "" : "s"}`,
    };
  }

  return {
    status: "active",
    daysRemaining: diffDays,
    label: `Expiry recorded (${diffDays} days remaining)`,
  };
}
