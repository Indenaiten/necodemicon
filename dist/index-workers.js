import os from 'node:os';
import path from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { Project } from './store.js';
export async function parseInWorkers(root, jobs, onBatch) {
    const n = Math.max(1, Math.min((os.availableParallelism?.() ?? 2) - 0, 8));
    const size = 1500;
    let next = 0;
    let done = 0;
    const url = new URL(import.meta.url);
    await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) => {
        const w = new Worker(url, { workerData: { root } });
        const feed = () => {
            if (next >= jobs.length)
                return void w.postMessage(null);
            const part = jobs.slice(next, next + size);
            next += size;
            w.postMessage(part);
        };
        w.on('message', (items) => {
            done += items.length;
            onBatch(items, Math.min(done, jobs.length));
            feed();
        });
        w.on('error', reject);
        w.on('exit', () => resolve());
        feed();
    })));
}
if (!isMainThread && parentPort && workerData?.root) {
    const root = workerData.root;
    const p = new Project(root);
    const dir = path.join(root, 'issues');
    parentPort.on('message', (jobs) => {
        if (!jobs)
            return process.exit(0);
        const out = [];
        for (const j of jobs) {
            try {
                const i = p.readIssueFile(path.join(dir, j.id + '.md'), { hasDir: j.hasDir });
                if (i)
                    out.push(i);
            }
            catch { }
        }
        parentPort.postMessage(out);
    });
}
