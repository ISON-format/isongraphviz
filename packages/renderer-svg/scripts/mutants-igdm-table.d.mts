// Types of scripts/mutants-igdm-table.mjs for the vitest guard test.
export interface Patch { file: string; find: string; replace: string; count: number }
export interface Mutant { id: string; desc: string; patches: Patch[] }
export const MUTANTS: Mutant[];
