import type { Variable, VariableType } from "../../core/tokens";

export type ValueInputProps = { type: VariableType; value: string; onCommit: (value: string) => void; label: string };

export type VariableRowProps = { variable: Variable; modes: string[] };
