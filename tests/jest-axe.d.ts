declare module 'jest-axe' {
  export interface AxeViolationSummary {
    id: string;
    nodes: readonly unknown[];
  }

  export interface AxeResultSummary {
    violations: readonly AxeViolationSummary[];
  }

  export function axe(element: Element): Promise<AxeResultSummary>;
}
