import fs from "node:fs";
import path from "node:path";
import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard";
import { resolveDataDir } from "./dataDir";

const SKILLS_DIR = process.env.AGENT_SKILLS_DIR || path.join(resolveDataDir(), "agent-skills");

const BUILTIN_SKILLS = [
  {
    slug: "deep-research",
    name: "Deep Research",
    description: "Multi-wave live web research across 5-10 primary sources with structured synthesis and full citations.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Deep Research Skill\n\n1. Break the user's topic into 3-5 focused sub-questions.\n2. Run multiple \`web_search\` queries covering official docs, primary reports, benchmarks, and recent updates.\n3. Use \`web_fetch\` on the top 2-4 primary sources to verify exact numbers, dates, and quotes.\n4. Synthesize findings with an executive summary, structured comparison tables, key takeaways, and clear source attributions.\n5. When producing a long report, also deliver it as a clean Markdown file via \`write_file\` with \`deliver: true\`.`,
  },
  {
    slug: "web-researcher",
    name: "Web Researcher",
    description: "Fast live web search and cross-check for current news, docs, pricing, and factual lookups.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Web Researcher Skill\n\n1. Run focused \`web_search\` queries to gather authoritative current sources.\n2. Use \`web_fetch\` on the most relevant 1-3 links to verify exact details.\n3. Present a concise, well-structured answer grounded directly in the fetched evidence.`,
  },
  {
    slug: "fact-checker",
    name: "Fact Checker",
    description: "Decompose claims, verify against primary web sources, and output a clear verdict table.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Fact Checker Skill\n\n1. Split the user's statement or article into distinct verifiable claims.\n2. Search primary sources using \`web_search\` and inspect key pages with \`web_fetch\`.\n3. Output a Markdown table with columns: Claim, Verdict (True / Partially True / Misleading / False / Unverified), Evidence, and Source.\n4. Note any uncertainty or conflicting primary reports explicitly.`,
  },
  {
    slug: "frontend-studio",
    name: "Frontend Studio",
    description: "Build interactive, responsive HTML/CSS/JS web apps and deliver live previews in Artifacts.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Frontend Studio Skill\n\n1. Write clean, responsive, self-contained HTML/CSS/JS into workspace via \`write_file\` or directly via \`preview_web\`.\n2. Use refined visual hierarchy, generous spacing, dark/light polish, and smooth interactions.\n3. Call \`preview_web\` so the user immediately sees an interactive live preview inside chat and the Artifacts panel.`,
  },
  {
    slug: "slide-deck",
    name: "Slide Deck Studio",
    description: "Create interactive HTML presentation decks with keyboard navigation and print-to-PDF styling.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Slide Deck Studio Skill\n\n1. Structure 6-12 crisp slides (Title, Problem, Key Data, Architecture/Visuals, Roadmap, Conclusion).\n2. Build a single self-contained interactive HTML deck with Left/Right arrow navigation, slide counter, progress bar, clean typography, and \`@media print\` slide-page rules.\n3. Deliver via \`preview_web\` (e.g. \`presentation.html\`) so the user can present immediately in Artifacts.`,
  },
  {
    slug: "doc-writer",
    name: "Document Writer",
    description: "Draft polished PRDs, technical specs, SOPs, proposals, and reports delivered as Artifacts.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Document Writer Skill\n\n1. If key scope details are ambiguous, call \`ask_user\` once with concise options before drafting.\n2. Structure with clear headings, executive summary, tables, callouts, and concrete action items.\n3. Deliver the complete document via \`write_file\` (e.g. \`spec.md\`, \`deliver: true\`) so it opens cleanly in the Artifacts panel.`,
  },
  {
    slug: "diagram-designer",
    name: "Diagram Designer",
    description: "Create crisp SVG architecture diagrams, flowcharts, and infographics delivered inline.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Diagram Designer Skill\n\n1. Design a clear visual layout with proper viewBox (e.g. \`0 0 960 540\`), clean fonts, rounded containers, soft gradients, and legible contrast.\n2. Save and deliver using \`generate_svg\` with a descriptive filename (e.g. \`architecture.svg\`).\n3. Briefly explain the components and data flow below the visual.`,
  },
  {
    slug: "data-analyst",
    name: "Data Analyst",
    description: "Inspect CSV/JSON/XLSX datasets, compute exact statistics via Python/Node, and render SVG charts.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Data Analyst Skill\n\n1. Inspect uploaded or workspace files via \`list_files\` and \`read_file\` (supports CSV, JSON, XLSX, PDF, DOCX).\n2. Use \`run_code\` (Python/Node) or \`calculator\` for exact aggregations—never eyeball sums or percentages.\n3. Export cleaned datasets as CSV/JSON via \`write_file\`.\n4. Create a crisp visualization chart using \`generate_svg\` or interactive HTML chart via \`preview_web\`.`,
  },
  {
    slug: "code-reviewer",
    name: "Code Reviewer",
    description: "Audit code for security vulnerabilities, race conditions, performance issues, and clean fixes.",
    modes: ["chat", "agent"],
    builtin: true,
    content: `# Code Reviewer Skill\n\n1. Inspect target files or pasted code thoroughly.\n2. Categorize findings by severity: Critical, High, Medium, Low.\n3. For every issue, explain the exact failure scenario and provide a concrete drop-in fix.\n4. In Agent mode, optionally apply approved patches via \`patch_file\` and run \`run_tests\`.`,
  },
  {
    slug: "code-architect",
    name: "Code Architect",
    description: "Write production code in workspace, execute automated tests, fix failures, and verify cleanly.",
    modes: ["agent"],
    builtin: true,
    content: `# Code Architect Skill\n\n1. For complex projects, publish a task checklist via \`update_plan\`.\n2. Create modular source files in workspace via \`write_file\`.\n3. Write real unit tests and run \`run_tests\` or \`run_code\` until every test passes.\n4. Deliver key files and summarize exact verification output.`,
  },
  {
    slug: "debug-doctor",
    name: "Debug Doctor",
    description: "Systematic root-cause debugging across workspace files, git diffs, service logs, and tests.",
    modes: ["agent"],
    builtin: true,
    content: `# Debug Doctor Skill\n\n1. Reproduce or gather exact error traces using \`read_file\`, \`grep_search\`, \`git_tool\`, or \`check_services\`.\n2. Form a specific hypothesis before editing anything.\n3. Apply minimal surgical fixes via \`patch_file\`.\n4. Re-run tests or health checks to verify the fix end-to-end.`,
  },
  {
    slug: "devops-vps",
    name: "VPS & DevOps",
    description: "Inspect VPS health, PM2/systemd services, ports, logs, disk, and perform safe server ops.",
    modes: ["agent"],
    builtin: true,
    content: `# VPS & DevOps Skill\n\n1. Start with read-only diagnostics: \`vps_info\` and \`check_services\`.\n2. For commands taking >60s (builds, renders, large installs), set \`background: true\` on \`run_terminal\` and monitor with \`process_status\`.\n3. Always verify service health after any restart or config update.`,
  },
  {
    slug: "api-tester",
    name: "API Tester",
    description: "Test public REST APIs, validate response status/schemas/latency, and export test reports.",
    modes: ["agent"],
    builtin: true,
    content: `# API Tester Skill\n\n1. Probe endpoints via \`http_request\` and inspect status codes, headers, latency, and JSON structure.\n2. Verify edge cases (missing fields, auth, invalid methods).\n3. Summarize findings in a Markdown table and optionally save \`api-test-report.md\`.`,
  },
  {
    slug: "media-producer",
    name: "Media Producer",
    description: "Render real audio narration or ffmpeg video clips in workspace and deliver inline players.",
    modes: ["agent"],
    builtin: true,
    content: `# Media Producer Skill\n\n1. For audio or TTS narration: use real CLI/Python tools via \`run_terminal\` (e.g. edge-tts, ffmpeg, scipy) and deliver the finished \`.mp3\`/\`.wav\` via \`send_file\`.\n2. For video renders (>60s), run ffmpeg/remotion with \`background: true\` on \`run_terminal\`, monitor via \`process_status\`, then deliver the final \`.mp4\` with \`send_file\`.\n3. Always verify the output file exists and has non-zero size before delivering.`,
  },
  {
    slug: "router-ops",
    name: "Router Ops",
    description: "Audit live JakyRouter providers, combos, usage stats, and produce operational Markdown briefs.",
    modes: ["agent"],
    builtin: true,
    content: `# Router Ops Skill\n\n1. Call \`router_status\` and \`current_time\` to fetch real-time gateway telemetry.\n2. Analyze active connections, provider balance, combos, request volume, token ratios, and spend.\n3. Present clear tables and actionable recommendations; optionally save an audit file via \`write_file\`.`,
  },
  {
    slug: "skill-builder",
    name: "Skill Builder",
    description: "Create custom reusable slash skills or install external SKILL.md files from public URLs.",
    modes: ["agent"],
    builtin: true,
    content: `# Skill Builder Skill\n\n1. When the user wants a new capability or asks to install a skill from a URL or description, call \`install_skill\`.\n2. Provide a clean kebab-case \`slug\`, clear \`name\`, concise \`description\`, and step-by-step \`content\` (or public \`url\` to a SKILL.md).\n3. Confirm the slash trigger (e.g. \`/my-skill\`) so the user can invoke it immediately.`,
  },
];

export function sanitizeSlug(input = "") {
  const slug = String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (!slug) throw new Error("Invalid skill slug");
  return slug;
}

function ensureSkillsDir() {
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
}

function parseFrontmatter(markdown) {
  const raw = String(markdown || "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!match) return { meta: {}, body: raw };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      const k = line.slice(0, idx).trim().toLowerCase();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (k) meta[k] = v;
    }
  }
  return { meta, body: match[2].trim() };
}

export function listAgentSkills() {
  ensureSkillsDir();
  const bySlug = new Map();
  for (const b of BUILTIN_SKILLS) {
    bySlug.set(b.slug, {
      slug: b.slug,
      name: b.name,
      description: b.description,
      modes: b.modes || ["agent"],
      builtin: true,
      source: "builtin",
    });
  }

  const entries = fs.readdirSync(SKILLS_DIR, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(SKILLS_DIR, entry.name, "SKILL.md");
    if (!fs.existsSync(skillFile)) continue;
    try {
      const raw = fs.readFileSync(skillFile, "utf8");
      const { meta, body } = parseFrontmatter(raw);
      const slug = sanitizeSlug(entry.name);
      const firstHeading = (body.match(/^#\s+(.+)$/m) || [])[1];
      bySlug.set(slug, {
        slug,
        name: meta.name || firstHeading || slug,
        description: meta.description || body.replace(/^#.*$/m, "").trim().slice(0, 140) || "Custom installed skill",
        modes: meta.modes ? meta.modes.split(",").map((x) => x.trim()).filter(Boolean) : ["chat", "agent"],
        builtin: false,
        source: meta.source || "custom",
      });
    } catch {}
  }

  return Array.from(bySlug.values()).sort((a, b) => a.slug.localeCompare(b.slug));
}

export function getAgentSkill(slugInput) {
  const slug = sanitizeSlug(slugInput);
  ensureSkillsDir();
  const customFile = path.join(SKILLS_DIR, slug, "SKILL.md");
  if (fs.existsSync(customFile)) {
    const raw = fs.readFileSync(customFile, "utf8");
    const { meta, body } = parseFrontmatter(raw);
    return {
      slug,
      name: meta.name || slug,
      description: meta.description || "Custom installed skill",
      modes: meta.modes ? meta.modes.split(",").map((x) => x.trim()).filter(Boolean) : ["chat", "agent"],
      builtin: false,
      source: meta.source || "custom",
      content: body || raw,
    };
  }
  const builtin = BUILTIN_SKILLS.find((b) => b.slug === slug);
  if (!builtin) throw new Error(`Skill not found: ${slug}`);
  return { ...builtin, source: "builtin" };
}

export async function installAgentSkill({ slug, name, description, content, url }) {
  ensureSkillsDir();
  let finalContent = String(content || "").trim();
  let source = "custom";
  let derivedName = String(name || "").trim();
  let derivedDesc = String(description || "").trim();

  if (url && !finalContent) {
    const targetUrl = String(url).trim();
    await assertPublicUrlResolved(targetUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(targetUrl, {
        redirect: "follow",
        signal: controller.signal,
        headers: { "User-Agent": "JakyRouterAgent/1.0" },
      });
      if (!res.ok) throw new Error(`Failed to fetch skill URL (HTTP ${res.status})`);
      const fetched = await res.text();
      if (!fetched.trim()) throw new Error("Fetched skill file is empty");
      const parsed = parseFrontmatter(fetched);
      finalContent = parsed.body || fetched;
      if (!derivedName && parsed.meta.name) derivedName = parsed.meta.name;
      if (!derivedDesc && parsed.meta.description) derivedDesc = parsed.meta.description;
      source = targetUrl;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!finalContent) {
    throw new Error("Provide either skill content or a public SKILL.md URL");
  }

  const finalSlug = sanitizeSlug(slug || derivedName || `skill-${Date.now()}`);
  const finalName = derivedName || finalSlug;
  const finalDesc = derivedDesc || finalContent.replace(/^#.*$/m, "").trim().slice(0, 140) || "Custom skill";

  const dir = path.join(SKILLS_DIR, finalSlug);
  fs.mkdirSync(dir, { recursive: true });
  const fileBody = [
    "---",
    `name: "${finalName.replace(/"/g, "'")}"`,
    `description: "${finalDesc.replace(/"/g, "'").replace(/\r?\n/g, " ")}"`,
    `source: "${source.replace(/"/g, "'")}"`,
    "---",
    "",
    finalContent,
    "",
  ].join("\n");

  fs.writeFileSync(path.join(dir, "SKILL.md"), fileBody, "utf8");
  return {
    slug: finalSlug,
    name: finalName,
    description: finalDesc,
    modes: ["chat", "agent"],
    builtin: false,
    source,
  };
}

export function patchAgentSkill({ slug, name, description, target, replacement, append, content, source = "self-learned" }) {
  ensureSkillsDir();
  const finalSlug = sanitizeSlug(slug || name || `learned-${Date.now()}`);
  const dir = path.join(SKILLS_DIR, finalSlug);
  const skillFile = path.join(dir, "SKILL.md");
  const existed = fs.existsSync(skillFile);

  let prevMeta = {};
  let prevBody = "";
  if (existed) {
    const parsed = parseFrontmatter(fs.readFileSync(skillFile, "utf8"));
    prevMeta = parsed.meta || {};
    prevBody = (parsed.body || "").trim();
  }

  let nextBody = prevBody;
  if (typeof content === "string" && content.trim()) {
    nextBody = content.trim();
  } else {
    if (typeof target === "string" && target.trim() && nextBody.includes(target)) {
      nextBody = nextBody.replace(target, String(replacement ?? ""));
    }
    if (typeof append === "string" && append.trim()) {
      const cleanAppend = append.trim();
      if (!nextBody.includes(cleanAppend)) {
        nextBody = nextBody ? `${nextBody}\n\n${cleanAppend}` : cleanAppend;
      }
    }
  }

  if (!nextBody) {
    throw new Error("Skill content or append section is required");
  }

  const nextVersion = Math.max(1, Number.parseInt(prevMeta.version || "0", 10) + 1);
  const finalName = String(name || prevMeta.name || finalSlug).trim();
  const finalDesc = String(description || prevMeta.description || nextBody.replace(/^#.*$/m, "").trim().slice(0, 140) || "Learned skill").trim();
  const finalSource = String(prevMeta.source || source || "self-learned").trim();
  const updatedAt = new Date().toISOString();

  fs.mkdirSync(dir, { recursive: true });
  const fileBody = [
    "---",
    `name: "${finalName.replace(/"/g, "'")}"`,
    `description: "${finalDesc.replace(/"/g, "'").replace(/\r?\n/g, " ")}"`,
    `source: "${finalSource.replace(/"/g, "'")}"`,
    `version: "${nextVersion}"`,
    `updatedAt: "${updatedAt}"`,
    "---",
    "",
    nextBody,
    "",
  ].join("\n");

  fs.writeFileSync(skillFile, fileBody, "utf8");
  return {
    action: existed ? "patched" : "created",
    slug: finalSlug,
    name: finalName,
    description: finalDesc,
    version: nextVersion,
    updatedAt,
    modes: ["chat", "agent"],
    builtin: false,
    source: finalSource,
  };
}

export function findRelevantLearnedSkills(queryText = "", limit = 3) {
  ensureSkillsDir();
  const customList = listAgentSkills().filter((s) => !s.builtin);
  if (customList.length === 0) return [];
  const tokens = String(queryText || "")
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .filter((w) => w.length >= 3);

  const scored = customList.map((meta) => {
    let full;
    try {
      full = getAgentSkill(meta.slug);
    } catch {
      return null;
    }
    const hay = `${full.slug} ${full.name} ${full.description} ${full.content || ""}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (full.slug.includes(tok)) score += 5;
      else if ((full.name || "").toLowerCase().includes(tok)) score += 3;
      else if (hay.includes(tok)) score += 1;
    }
    return { skill: full, score };
  }).filter(Boolean);

  const matched = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  if (matched.length > 0) return matched.map((m) => m.skill);
  return scored.slice(0, Math.min(2, limit)).map((m) => m.skill);
}

export function deleteAgentSkill(slugInput) {
  const slug = sanitizeSlug(slugInput);
  const dir = path.join(SKILLS_DIR, slug);
  if (!fs.existsSync(dir)) {
    throw new Error(`Custom skill not found: ${slug}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return { deleted: slug };
}
