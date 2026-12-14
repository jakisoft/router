import fs from "node:fs";
import path from "node:path";
import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard";

const SKILLS_DIR = process.env.AGENT_SKILLS_DIR || "/var/lib/9router/agent-skills";

const BUILTIN_SKILLS = [
  {
    slug: "frontend-studio",
    name: "Frontend Studio",
    description: "Build interactive, responsive HTML/CSS/JS web apps and deliver live previews directly in chat.",
    builtin: true,
    content: `# Frontend Studio Skill\n\nWhen building UI, landing pages, calculators, dashboards, or interactive widgets:\n1. Write clean, responsive, self-contained HTML/CSS/JS into the workspace (e.g. \`index.html\`) via \`write_file\`.\n2. Use modern visual hierarchy, generous spacing, smooth micro-interactions, and clean typography.\n3. Call \`preview_web\` so the user immediately sees an interactive live preview inside the chat.\n4. If logic is non-trivial, verify key functions with \`run_tests\` or \`run_terminal\`.`,
  },
  {
    slug: "code-architect",
    name: "Code Architect",
    description: "Write production code in workspace, execute automated tests, fix failures, and verify cleanly.",
    builtin: true,
    content: `# Code Architect Skill\n\nWhen asked to implement software or algorithms:\n1. Create modular source files in the workspace via \`write_file\`.\n2. Write real unit tests (e.g. Node \`node:test\` or Python \`unittest\`/\`pytest\`).\n3. Run \`run_tests\` or \`run_terminal\` to verify every test passes.\n4. If any test fails, inspect stdout/stderr, fix the code, and re-run until green.\n5. Summarize files created and exact test results.`,
  },
  {
    slug: "web-researcher",
    name: "Web Researcher",
    description: "Perform multi-source live web research, cross-check facts, and compile a cited Markdown report.",
    builtin: true,
    content: `# Web Researcher Skill\n\n1. Run focused \`web_search\` queries to gather authoritative current sources.\n2. Use \`web_fetch\` on the top 1-3 primary links to verify exact numbers, dates, and quotes.\n3. Synthesize findings into a structured Markdown report with a comparison table and inline source links.\n4. Save the full report to workspace (e.g. \`research-report.md\`) via \`write_file\` with \`deliver: true\`.`,
  },
  {
    slug: "data-analyst",
    name: "Data Analyst",
    description: "Inspect CSV/JSON datasets, compute accurate statistics, export CSVs, and render SVG charts.",
    builtin: true,
    content: `# Data Analyst Skill\n\n1. Inspect uploaded or workspace files via \`list_files\`, \`read_file\`, or \`transform_data\`.\n2. Use \`run_terminal\` (Node/Python) or \`calculator\` for exact aggregations—never eyeball sums or percentages.\n3. Export cleaned datasets as CSV/JSON via \`write_file\`.\n4. Create a crisp data visualization chart using \`generate_svg\` so the user can preview it inline.`,
  },
  {
    slug: "diagram-designer",
    name: "Diagram Designer",
    description: "Create crisp SVG architecture diagrams, flowcharts, and infographics delivered inline.",
    builtin: true,
    content: `# Diagram Designer Skill\n\n1. Design a clear visual layout with proper viewBox (e.g. \`0 0 900 520\`), clean fonts, rounded containers, subtle gradients, and legible contrast.\n2. Save and deliver using \`generate_svg\` with a descriptive filename (e.g. \`architecture.svg\`).\n3. Briefly explain the components and data flow below the visual.`,
  },
  {
    slug: "media-producer",
    name: "Media Producer",
    description: "Generate audio narration, sound clips, charts, or ffmpeg video renders and deliver inline players.",
    builtin: true,
    content: `# Media Producer Skill\n\n1. For audio narration or sound: use \`generate_audio\` (or Python/ffmpeg in \`run_terminal\` to create \`.wav\`/\`.mp3\`) and deliver via \`send_file\`.\n2. For animated charts or short videos: generate frames/video via \`run_terminal\` (Python/ffmpeg if available) into \`.mp4\` or \`.webm\`, then call \`send_file\` so the user gets an inline video player.\n3. Always verify the output file exists and has non-zero size before sending.`,
  },
  {
    slug: "router-ops",
    name: "Router Ops",
    description: "Audit live JakyRouter providers, combos, usage stats, and produce operational Markdown briefs.",
    builtin: true,
    content: `# Router Ops Skill\n\n1. Call \`router_status\` and \`current_time\` to fetch real-time gateway telemetry.\n2. Analyze active connections, provider balance, combos, request volume, token ratios, and spend.\n3. Present clear tables and actionable recommendations; optionally save a timestamped audit file via \`write_file\`.`,
  },
  {
    slug: "skill-builder",
    name: "Skill Builder",
    description: "Create custom reusable slash skills or install external SKILL.md files from public URLs.",
    builtin: true,
    content: `# Skill Builder Skill\n\n1. When the user wants a new capability or asks to install a skill from a URL or description, call \`install_skill\`.\n2. Provide a clean kebab-case \`slug\`, clear \`name\`, concise \`description\`, and step-by-step \`content\` (or public \`url\` to a SKILL.md).\n3. Confirm the slash trigger (e.g. \`/my-skill\`) so the user can invoke it immediately in future chats.`,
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
    builtin: false,
    source,
  };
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
