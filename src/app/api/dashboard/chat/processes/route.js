import { execFileSync } from "node:child_process";
import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { listBackgroundProcesses, stopBackgroundProcess } from "@/lib/agentToolExecutor";
import { sanitizeSessionId } from "@/lib/agentWorkspace";

const SELF_PORTS = new Set([20127, 20128]);

function collectDescendantPids(rootPids) {
  const set = new Set(rootPids.filter((p) => Number.isInteger(p) && p > 0));
  if (set.size === 0) return set;
  try {
    const psOut = execFileSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8", timeout: 1500 });
    const childrenByParent = new Map();
    for (const line of psOut.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
      if (!m) continue;
      const pid = Number.parseInt(m[1], 10);
      const ppid = Number.parseInt(m[2], 10);
      if (!childrenByParent.has(ppid)) childrenByParent.set(ppid, []);
      childrenByParent.get(ppid).push(pid);
    }
    const queue = Array.from(set);
    while (queue.length > 0) {
      const cur = queue.shift();
      const kids = childrenByParent.get(cur) || [];
      for (const k of kids) {
        if (!set.has(k)) {
          set.add(k);
          queue.push(k);
        }
      }
    }
  } catch {}
  return set;
}

function detectListeningPortsForPids(pidToProc) {
  const results = [];
  if (pidToProc.size === 0) return results;
  try {
    const ssOut = execFileSync("ss", ["-tlnp"], { encoding: "utf8", timeout: 1500 });
    for (const line of ssOut.split(/\r?\n/)) {
      const portMatch = /(?:\*|0\.0\.0\.0|127\.0\.0\.1|\[::\]|\[::1\]):(\d{4,5})\s/.exec(line);
      if (!portMatch) continue;
      const port = Number.parseInt(portMatch[1], 10);
      if (port < 1024 || port > 65535 || SELF_PORTS.has(port)) continue;
      const pidMatches = [...line.matchAll(/pid=(\d+)/g)];
      for (const pm of pidMatches) {
        const pid = Number.parseInt(pm[1], 10);
        const proc = pidToProc.get(pid);
        if (proc) {
          results.push({ port, proc });
          break;
        }
      }
    }
  } catch {}
  return results;
}

function extractDetectedPorts(processes = []) {
  const found = new Map();
  const runningProcs = processes.filter((p) => p.status === "running");

  const pidToProc = new Map();
  for (const proc of runningProcs) {
    if (!proc.pid) continue;
    const treePids = collectDescendantPids([proc.pid]);
    for (const pid of treePids) pidToProc.set(pid, proc);
  }
  for (const { port, proc } of detectListeningPortsForPids(pidToProc)) {
    if (!found.has(port)) {
      found.set(port, {
        port,
        processId: proc.processId,
        command: proc.command,
        liveSocket: true,
        proxyUrl: `/api/dashboard/chat/preview-proxy/${port}/`,
      });
    }
  }

  const patterns = [
    /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{4,5})/gi,
    /(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{4,5})/gi,
    /(?:--port|-p|port\s*[=:]?\s*|http\.server\s+)(\d{4,5})/gi,
  ];
  for (const proc of runningProcs) {
    const hay = `${proc.command || ""}\n${proc.outputTail || ""}`;
    for (const re of patterns) {
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(hay)) !== null) {
        const port = Number.parseInt(m[1], 10);
        if (port >= 1024 && port <= 65535 && !SELF_PORTS.has(port) && !found.has(port)) {
          found.set(port, {
            port,
            processId: proc.processId,
            command: proc.command,
            liveSocket: false,
            proxyUrl: `/api/dashboard/chat/preview-proxy/${port}/`,
          });
        }
      }
    }
  }
  return Array.from(found.values());
}

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
  const includeTail = searchParams.get("tail") === "1";
  const processes = listBackgroundProcesses(sessionId, true);
  const detectedPorts = extractDetectedPorts(processes);
  const out = includeTail ? processes : processes.map(({ outputTail, ...rest }) => rest);
  return NextResponse.json({ sessionId, processes: out, detectedPorts });
}

export async function DELETE(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
  const processId = searchParams.get("processId") || "";
  if (!processId) {
    return NextResponse.json({ error: "Missing processId" }, { status: 400 });
  }
  const res = stopBackgroundProcess(sessionId, processId);
  if (res?.error) {
    return NextResponse.json({ error: res.error }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...res });
}
