// Roles offered on the voice interview setup page.
//
// `value` is what we send to POST /api/interviews and put in the session URL.
// lib/interview/prompt.ts (roleName) turns 'swe' into "Software Engineer" and uses any
// other value as-is in the interviewer prompt ("... for a <role> position"), so the
// other values are written as readable job titles.
import { Atom, Brain, Code, Database, Stack, type Icon } from '@phosphor-icons/react';

export type RoleOption = {
  value: string;
  label: string;
  note: string;
  icon: Icon;
  tint: string;
};

export const ROLES: RoleOption[] = [
  {
    value: 'swe',
    label: 'Software Engineer',
    note: 'General tech screen',
    icon: Code,
    tint: 'bg-brand-blue-soft',
  },
  {
    value: 'Frontend Engineer',
    label: 'Frontend',
    note: 'Frontend engineering role',
    icon: Atom,
    tint: 'bg-brand-pink-soft',
  },
  {
    value: 'Backend Engineer',
    label: 'Backend',
    note: 'Backend engineering role',
    icon: Database,
    tint: 'bg-brand-teal-soft',
  },
  {
    value: 'Full-Stack Engineer',
    label: 'Full-Stack',
    note: 'Full-stack engineering role',
    icon: Stack,
    tint: 'bg-brand-orange-soft',
  },
  {
    value: 'AI Engineer',
    label: 'AI Engineer',
    note: 'AI / ML engineering role',
    icon: Brain,
    tint: 'bg-brand-violet-soft',
  },
];

/** Human-readable role name for a stored role value ('swe' → 'Software Engineer'). */
export function roleLabel(role: string | null | undefined): string {
  if (!role) return 'Software Engineer';
  return role === 'swe' ? 'Software Engineer' : role;
}
