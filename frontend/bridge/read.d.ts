export type Summary = {
  kind: "reads";
  reads: number;
  from: string;
  to: string;
};
export function extract(paste?: string): string[][] | Summary | null;
