export function log(message) {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

export function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
