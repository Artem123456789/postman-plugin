/** Short method labels for narrow columns, as Postman shows them (DEL, OPT…). */
export function methodLabel(method: string): string {
  const upper = method.toUpperCase();
  if (upper === 'DELETE') return 'DEL';
  if (upper === 'OPTIONS') return 'OPT';
  return upper.slice(0, 5);
}

/** The CSS class that colors a method (see the --method-* variables in app.css). */
export const methodClass = (method: string) => `method-${method.toLowerCase()}`;
