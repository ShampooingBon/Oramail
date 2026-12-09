export type MailItem = {
  id: string; sender: string; email: string; subject: string; preview: string;
  body: string; time: string; unread: boolean; star: boolean; folder: string;
};

export function decodeBase64(value = "") {
  try { return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); }
  catch { return ""; }
}

export function stripHtml(value = "") {
  return value.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
}

export function header(headers: {name?: string|null; value?: string|null}[], name: string) {
  return headers.find(h => h.name?.toLowerCase() === name.toLowerCase())?.value || "";
}

export function htmlToText(value = "") { return stripHtml(value); }
