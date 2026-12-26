/** Shared helpers for command-line scripts (argument parsing, hidden password prompt, repositories). */
import type { Repositories } from "../../src/server/repositories/types";

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (c === "\u0003") {
          stdin.setRawMode(false);
          reject(new Error("Cancelled"));
          return;
        }
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

export async function readPassword(envVar = "ADMIN_PASSWORD"): Promise<string> {
  if (process.env[envVar]) return process.env[envVar] as string;
  if (!process.stdin.isTTY) throw new Error(`No terminal for a password prompt. Set ${envVar} for this command.`);
  const first = await promptHidden("Password: ");
  const second = await promptHidden("Repeat password: ");
  if (first !== second) throw new Error("Passwords do not match.");
  return first;
}

export async function openRepos(): Promise<{ repos: Repositories; close: () => Promise<void> }> {
  const driver = process.env.DB_DRIVER ?? "local";
  if (driver === "mongodb") {
    const { connectMongo, readMongoConfig } = await import("../../src/server/db/mongo");
    const { createMongoRepositories } = await import("../../src/server/repositories/mongodb");
    const { uri, dbName } = readMongoConfig();
    const { client } = await connectMongo(uri, dbName);
    return { repos: await createMongoRepositories({ client, dbName }), close: async () => {
        await client.close();
      },
    };
  }
  const { openDatabase } = await import("../../src/server/db/client");
  const { createLocalRepositories } = await import("../../src/server/repositories/local");
  const handle = openDatabase();
  return { repos: createLocalRepositories(handle), close: async () => {
      handle.sqlite.close();
    },
  };
}


export function assertStrongPassword(password: string) {
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("Password must be at least 10 characters and include letters and numbers.");
  }
}
