// Step 21: a store that survives between runs. LangGraph's InMemoryStore forgets when the program ends,
// so this one also writes every change to a JSON file. A real system would use a database.
import { InMemoryStore, type Operation, type OperationResults, type PutOperation } from "@langchain/langgraph";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export class FileStore extends InMemoryStore {
  private saved = new Map<string, PutOperation>();
  private constructor(private file: string) { super(); }

  static async open(file: string) {
    const store = new FileStore(file);
    if (existsSync(file)) await store.batch(JSON.parse(readFileSync(file, "utf8")) as PutOperation[]);
    return store;
  }

  // Every read and write of a store goes through batch(), so this is the one method to extend.
  override async batch<Op extends readonly Operation[]>(operations: Op): Promise<OperationResults<Op>> {
    const results = await super.batch(operations);
    const writes = (operations as readonly Operation[]).filter((op): op is PutOperation => "value" in op);
    if (writes.length) {
      for (const op of writes) this.saved.set(JSON.stringify([op.namespace, op.key]), op);
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify([...this.saved.values()], null, 2));
    }
    return results;
  }
}
