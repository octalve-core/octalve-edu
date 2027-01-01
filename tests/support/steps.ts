import { prisma } from "@/lib/db";

type Work = (...args: unknown[]) => unknown;

/// Runs `work` and counts what it asks of the database inside the app's transactions: each query, and each raw statement, is one step. On a hosted database every step is a trip across the network and
/// a transaction has a time limit, so what is done for a whole school at once has to take as many steps for many people as for a few (task 0106).
export async function countSteps<T>(work: () => Promise<T>): Promise<{ steps: number; result: T }> {
  const client = prisma as unknown as { $transaction: (fn: Work, options?: unknown) => Promise<unknown> };
  const original = client.$transaction;
  let steps = 0;
  const counted = (target: object): object =>
    new Proxy(target, {
      get(from, key) {
        const value = Reflect.get(from, key) as unknown;
        if (typeof value === "function")
          return (...args: unknown[]) => {
            steps++;
            return (value as Work).apply(from, args);
          };
        // `tx.invoice` and the like: the queries are one level down.
        return typeof value === "object" && value !== null ? counted(value) : value;
      },
    });
  client.$transaction = (fn, options) => original.call(prisma, (tx: unknown) => fn(counted(tx as object)), options);
  try {
    return { result: await work(), steps };
  } finally {
    client.$transaction = original;
  }
}
