type ContactFields = {
  [key: string]: unknown;
  contact?: string;
  contactPerson?: string | null;
  phone?: string;
  email?: string;
};

/** Telegram username from contact (@user, user, t.me/user). */
export function telegramHandle(value?: string | null): string | null {
  if (!value) return null;
  const raw = value.trim();
  const fromUrl = raw.match(
    /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z][A-Za-z0-9_]{4,31})\/?$/i,
  );
  if (fromUrl) return fromUrl[1];
  const withAt = raw.match(/^@([A-Za-z][A-Za-z0-9_]{4,31})$/);
  if (withAt) return withAt[1];
  if (/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(raw)) return raw;
  return null;
}

export function telegramUrl(handle: string): string {
  return "https://t.me/" + handle.replace(/^@/, "");
}

/** Digits for tel: link; returns null if not a phone-like value. */
export function phoneHref(value?: string | null): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (telegramHandle(raw)) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return null;
  const digits = raw.replace(/\D+/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (!/^[\d\s()+.\-]+$/.test(raw)) return null;
  return "tel:+" + digits.replace(/^00/, "").replace(/^0(?=\d{9}$)/, "380");
}

export function clientContacts(client: ContactFields) {
  const fields = {
    contactPerson: client.contactPerson ?? "",
    phone: client.phone ?? "",
    email: client.email ?? "",
  };
  if (client.contactPerson != null || !client.contact) return fields;
  // A previous card could contain a name, number, email, or free-form notes.
  // Keep the original value intact and only suggest unambiguous segments.
  for (const part of client.contact
    .split(/[,;|\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (telegramHandle(part)) continue;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part) && !fields.email)
      fields.email = part;
    else if (
      /^\+?[\d\s().-]+$/.test(part) &&
      part.replace(/\D/g, "").length >= 5 &&
      !fields.phone
    )
      fields.phone = part;
    else if (
      /^[\p{L}][\p{L}\p{M}’' -]{0,159}$/u.test(part) &&
      !fields.contactPerson
    )
      fields.contactPerson = part;
  }
  return fields;
}
