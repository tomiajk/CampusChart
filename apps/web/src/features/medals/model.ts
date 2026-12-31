export type Medal = {
  id: string;
  title: string;
  tier: string;
  description: string;
  design: number;
  earned?: string;
  edition?: string;
  times?: number;
  slot?: number;
};
export type Collection = { items: Medal[]; total: number };
