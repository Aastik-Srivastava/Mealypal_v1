export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9\s]/g, '');
}

export function findExactMatch(
  normalized: string,
  foods: Array<{ id: string; name: string }>,
): string | null {
  const match = foods.find((food) => food.name.toLowerCase() === normalized);
  return match?.id ?? null;
}

export function findContainsMatches(
  normalized: string,
  foods: Array<{ id: string; name: string }>,
): string[] {
  if (!normalized) {
    return [];
  }

  return foods
    .filter((food) => food.name.toLowerCase().includes(normalized))
    .slice(0, 10)
    .map((food) => food.id);
}
