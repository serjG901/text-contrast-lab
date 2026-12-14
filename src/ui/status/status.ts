export type StatusTone =
  | "neutral"
  | "loading"
  | "success"
  | "warning"
  | "error";

export interface StatusPresentation {
  readonly tone: StatusTone;
  readonly message: string;
}
