export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'error' | 'info';

export type BadgeConfigValue =
  | string
  | {
      label?: string;
      variant?: BadgeVariant;
    };

export interface BadgePresetOptionsLike {
  badges?: Record<string, BadgeConfigValue>;
  normalizeCase?: boolean;
}

export interface ResolvedBadge {
  label: string;
  variant: BadgeVariant;
}

export function resolveBadgeFromValue(
  value: unknown,
  options?: BadgePresetOptionsLike
): ResolvedBadge | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (raw === '') return null;

  const normalizeCase = options?.normalizeCase ?? true;
  const key = normalizeCase ? raw.toLowerCase() : raw;
  const mapping = options?.badges;
  const mapped = mapping ? mapping[key] : undefined;

  if (mapped == null) {
    return { label: raw, variant: 'neutral' };
  }
  if (typeof mapped === 'string') {
    return { label: mapped, variant: 'neutral' };
  }
  return {
    label: mapped.label ?? raw,
    variant: mapped.variant ?? 'neutral',
  };
}
