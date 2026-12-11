import { decodeJwt } from "jose";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The 10-digit mobile in a `phone` claim, or null. Same rules as the backend's
 * normalize_phone_to_mobile: not anon, not a UUID, at least 10 digits.
 */
function mobileFrom(phone: unknown): string | null {
	if (typeof phone !== "string") return null;
	const value = phone.trim();
	if (!value || ["anon", "anonymous"].includes(value.toLowerCase()) || UUID.test(value)) return null;
	const digits = value.replace(/\D/g, "");
	return digits.length >= 10 ? digits.slice(-10) : null;
}

/**
 * Whether a token belongs to a signed-in farmer, the only user the interactive
 * endpoint serves. Mirrors the backend check in app/routers/agui.py: a `sub`, a
 * usable `phone` claim, and not anonymous. Only `phone` counts: the backend
 * ignores `mobile`, so a mobile-only token would get 403 FARMER_SIGN_IN_REQUIRED.
 */
export function isSignedInFarmerToken(token: string | null): boolean {
	if (!token) return false;
	try {
		const claims = decodeJwt(token) as Record<string, unknown>;
		if (claims.anonymous || claims.is_guest_user === true) return false;
		if (!String(claims.sub ?? "").trim()) return false;
		return mobileFrom(claims.phone) !== null;
	} catch {
		return false;
	}
}
