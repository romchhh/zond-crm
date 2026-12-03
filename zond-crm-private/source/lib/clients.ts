type ContactFields = {
  [key: string]: unknown;
  contact?: string;
  contactPerson?: string | null;
  phone?: string;
  email?: string;
};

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
