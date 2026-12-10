/** Design tokens (BUILD_SPEC §7). Mirrored in apps/web/app/globals.css. */
export const colors = {
  bg: '#FAF7F2',
  surface: '#FFFFFF',
  ink: '#1B2A3A',
  inkMuted: '#5B6B7B',
  primary: '#123C5A',
  primaryText: '#FFFFFF',
  avni: '#E8735A',
  avniSoft: '#FCE9E3',
  /** Text-safe coral (AA ≥ 4.5 on surface, bg and avniSoft). Use `avni` for fills/icons, `avniInk` for text. */
  avniInk: '#AA4020',
  /** Text on coral fills (`avni`): dark ink passes AA (4.9:1), white does not (3.0:1). */
  onAvni: '#1B2A3A',
  success: '#2E8B57',
  successSoft: '#E5F4EA',
  successInk: '#1E6B42',
  warning: '#C98A0B',
  warningSoft: '#FBF1DC',
  warningInk: '#8A5A00',
  danger: '#C0392B',
  dangerSoft: '#FBE7E5',
  border: '#E8E2D9',
  offline: '#6B7A8A',
};
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const type = {
  display: 28,
  title: 22,
  heading: 18,
  body: 17 /* minimum, readable for parents */,
  label: 15,
  caption: 13,
  number: 20,
};
/** Minimum touch target (pt). */
export const TOUCH = 44;
