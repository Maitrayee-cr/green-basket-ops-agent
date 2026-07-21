export function normalizeProductName(value: string) {
  return value.normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/\s*\((?:new|duplicate|copy)\)\s*$/iu, "")
    .replace(/(\d+)\s*(?:kilograms?|kgs?)/giu, "$1kg")
    .replace(/(\d+)\s*(?:grams?|gms?|gm|g)/giu, "$1g")
    .replace(/(\d+)\s*(?:millilitres?|milliliters?|mls?)/giu, "$1ml")
    .replace(/(\d+)\s*(?:litres?|liters?|ltrs?)/giu, "$1l")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
