/** Shared by dashboard pages on the server and in the browser. */

/** C-001 for the first customer, C-002 for the next, … */
export const customerNumber = (n: number) => `C-${String(n).padStart(3, "0")}`;

/** The customer page for an email address (base64url, so addresses stay out of links and logs). */
export function customerHref(email: string) {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `/admin/customers/${btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}
