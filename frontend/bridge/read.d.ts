export type Ranking = {
  title: string;
  date: string;
  reads: number;
  share: number;
};
export type Summary = {
  works?: Ranking[];
  kind: "reads";
  reads: number;
  from: string;
  to: string;
};
export function extract(paste?: string): string[][] | Summary | null;
