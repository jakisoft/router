import {
  ListChecks,
  HelpCircle,
  ClipboardCheck,
  Terminal,
  ActivitySquare,
  OctagonX,
  Server,
  Package,
  FlaskConical,
  MonitorPlay,
  FolderOpen,
  FileSearch,
  FileText,
  FilePlus2,
  FilePenLine,
  Trash2,
  Send,
  Brain,
  Network,
  Wand2,
  Plus,
  Shapes,
  Image as ImageIcon,
  Globe,
  Link2,
  Activity,
  Calculator,
  Clock,
  Bot,
  Code2,
  GitBranch,
  Cpu,
  Archive,
  ArrowLeftRight,
  FolderPlus,
  FolderInput,
} from "lucide-react";

export const AGENT_TOOLS_CATALOG = [
  {
    id: "web_search",
    label: "Web Search",
    desc: "Live internet search with citations",
    icon: Globe,
    chatSafe: true,
    category: "search",
    definition: {
      type: "function",
      function: {
        name: "web_search",
        description: "Search the live web for recent information, news, documentation, pricing, or facts. Results appear as source citations.",
        parameters: {
          type: "object",
          properties: { query: { type: "string" }, max_results: { type: "number" } },
          required: ["query"],
        },
      },
    },
  },
  {
    id: "web_fetch",
    label: "Web Fetch",
    desc: "Read public webpages & docs",
    icon: Link2,
    chatSafe: true,
    category: "search",
    definition: {
      type: "function",
      function: {
        name: "web_fetch",
        description: "Fetch and read the text content of a public http/https webpage or JSON endpoint for deep verification.",
        parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
      },
    },
  },
  {
    id: "ask_user",
    label: "Ask User",
    desc: "Interactive structured questions",
    icon: HelpCircle,
    chatSafe: true,
    category: "interaction",
    definition: {
      type: "function",
      function: {
        name: "ask_user",
        description: "Pause and present 1-4 structured interactive multiple-choice questions to the user (clickable options with short descriptions, recommended: true badge on the best default, single or multi-select, plus inline custom editing & Other free-text input). Always prefer this over plain-text A/B lists whenever clarifying user choices.",
        parameters: {
          type: "object",
          properties: {
            title: { type: "string", description: "Short header for the question card" },
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  question: { type: "string" },
                  multiSelect: { type: "boolean" },
                  allowOther: { type: "boolean" },
                  options: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        label: { type: "string" },
                        description: { type: "string" },
                        recommended: { type: "boolean" },
                      },
                      required: ["label"],
                    },
                  },
                },
                required: ["question", "options"],
              },
            },
          },
          required: ["questions"],
        },
      },
    },
  },
  {
    id: "propose_plan",
    label: "Propose Plan",
    desc: "Submit plan for user approval",
    icon: ClipboardCheck,
    chatSafe: false,
    category: "interaction",
    definition: {
      type: "function",
      function: {
        name: "propose_plan",
        description: "Present a detailed execution plan to the user and wait for explicit approval or revision feedback before executing write/terminal actions.",
        parameters: {
          type: "object",
          properties: {
            title: { type: "string" },
            summary: { type: "string" },
            steps: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  note: { type: "string" },
                  status: { type: "string", enum: ["pending", "in_progress", "done", "skipped", "failed"] },
                },
                required: ["title"],
              },
            },
          },
          required: ["title", "steps"],
        },
      },
    },
  },
  {
    id: "update_plan",
    label: "Live Plan",
    desc: "Update live task checklist",
    icon: ListChecks,
    chatSafe: false,
    category: "interaction",
    definition: {
      type: "function",
      function: {
        name: "update_plan",
        description: "Publish or update a live multi-step task checklist displayed persistently to the user.",
        parameters: {
          type: "object",
          properties: {
            steps: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  status: { type: "string", enum: ["pending", "in_progress", "done", "skipped", "failed"] },
                  note: { type: "string" },
                },
                required: ["title", "status"],
              },
            },
          },
          required: ["steps"],
        },
      },
    },
  },
  {
    id: "suggest_agent_mode",
    label: "Suggest Agent Mode",
    desc: "Offer 1-click switch to Agent when Chat tools aren't enough",
    icon: Bot,
    chatSafe: true,
    category: "interaction",
    definition: {
      type: "function",
      function: {
        name: "suggest_agent_mode",
        description: "In Chat mode, when the user asks for something requiring Agent-only tools (VPS terminal, running a live frontend/backend dev server, installing packages, running code/tests, git, PM2/VPS services, or router status), call this to present a 1-click button asking the user to switch to Agent mode.",
        parameters: {
          type: "object",
          properties: {
            reason: { type: "string", description: "Short clear reason why Agent mode is needed (match user language)" },
            capabilities: { type: "array", items: { type: "string" }, description: "2-4 short capability labels needed (e.g. 'VPS Console', 'Dev Server', 'Run Tests')" },
            suggestedPrompt: { type: "string", description: "Optional exact prompt to run immediately once the user clicks Switch to Agent" },
          },
          required: ["reason"],
        },
      },
    },
  },
  {
    id: "preview_web",
    label: "Live Web Preview",
    desc: "Render HTML artifact or live localhost server",
    icon: MonitorPlay,
    chatSafe: true,
    category: "artifacts",
    definition: {
      type: "function",
      function: {
        name: "preview_web",
        description: "Preview either a workspace HTML/CSS/JS file (pass path & optional html) OR a live running frontend/backend dev server on the VPS (pass port & optional urlPath).",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Workspace HTML file path (for static/multi-file web preview)" },
            html: { type: "string", description: "Optional HTML content to write to path" },
            port: { type: "integer", description: "Localhost port (1024-65535) of a running dev server to preview live" },
            urlPath: { type: "string", description: "Optional route path on live server, e.g. / or /dashboard" },
            title: { type: "string" },
          },
        },
      },
    },
  },
  {
    id: "generate_svg",
    label: "Generate SVG",
    desc: "Create visual diagrams & charts",
    icon: Shapes,
    chatSafe: true,
    category: "artifacts",
    definition: {
      type: "function",
      function: {
        name: "generate_svg",
        description: "Generate a clean standalone SVG diagram or chart, save it to workspace, and deliver inline.",
        parameters: {
          type: "object",
          properties: { filename: { type: "string" }, svg: { type: "string" }, caption: { type: "string" } },
          required: ["filename", "svg"],
        },
      },
    },
  },
  {
    id: "generate_image",
    label: "Generate Image",
    desc: "AI image via connected model",
    icon: ImageIcon,
    chatSafe: false,
    category: "artifacts",
    definition: {
      type: "function",
      function: {
        name: "generate_image",
        description: "Generate a raster PNG image using a connected image generation model and deliver inline.",
        parameters: {
          type: "object",
          properties: { prompt: { type: "string" }, model: { type: "string" }, filename: { type: "string" }, size: { type: "string" } },
          required: ["prompt", "model"],
        },
      },
    },
  },
  {
    id: "write_file",
    label: "Write File",
    desc: "Create & deliver docs/code",
    icon: FilePlus2,
    chatSafe: true,
    requiresApproval: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "write_file",
        description: "Create or overwrite a document, code, CSV, JSON, HTML, or Markdown file in workspace. Set deliver=true to attach as an artifact in chat.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            content: { type: "string" },
            deliver: { type: "boolean" },
          },
          required: ["path", "content"],
        },
      },
    },
  },
  {
    id: "send_file",
    label: "Send File / Media",
    desc: "Deliver workspace or VPS file",
    icon: Send,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "send_file",
        description: "Deliver any workspace document, image, audio, video, or safely copied absolute VPS file directly into chat and Workspace.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            title: { type: "string" },
            caption: { type: "string" },
            livePreview: { type: "boolean" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "list_files",
    label: "List Files",
    desc: "Browse or filter workspace files",
    icon: FolderOpen,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "list_files",
        description: "List files in the current session workspace, optionally filtered by substring or extension pattern.",
        parameters: {
          type: "object",
          properties: { pattern: { type: "string" } },
        },
      },
    },
  },
  {
    id: "read_file",
    label: "Read File",
    desc: "Read text, PDF, DOCX, XLSX, ZIP",
    icon: FileText,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "read_file",
        description: "Read a workspace file (text/code with optional startLine & endLine, plus PDF, DOCX, XLSX, PPTX, and ZIP extraction).",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            startLine: { type: "number" },
            endLine: { type: "number" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "grep_search",
    label: "Grep Search",
    desc: "Search text/regex in files",
    icon: FileSearch,
    chatSafe: false,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "grep_search",
        description: "Search for exact text or regex pattern across text/code files in the workspace.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string" },
            isRegex: { type: "boolean" },
            caseSensitive: { type: "boolean" },
          },
          required: ["query"],
        },
      },
    },
  },
  {
    id: "patch_file",
    label: "Patch File",
    desc: "Surgical search & replace",
    icon: FilePenLine,
    chatSafe: false,
    requiresApproval: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "patch_file",
        description: "Surgically replace an exact target text snippet inside an existing workspace file.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            target: { type: "string" },
            replacement: { type: "string" },
            replaceAll: { type: "boolean" },
          },
          required: ["path", "target", "replacement"],
        },
      },
    },
  },
  {
    id: "create_folder",
    label: "Create Folder",
    desc: "Create single or nested folders",
    icon: FolderPlus,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "create_folder",
        description: "Create one or multiple folders (including nested paths like src/components/ui) inside the session workspace.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Single folder path or comma-separated paths" },
            paths: { type: "array", items: { type: "string" }, description: "Array of folder paths to create" },
          },
        },
      },
    },
  },
  {
    id: "move_file",
    label: "Move / Copy",
    desc: "Rename, move or copy files & folders",
    icon: ArrowLeftRight,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "move_file",
        description: "Rename, move, or copy a file or folder inside the session workspace.",
        parameters: {
          type: "object",
          properties: {
            from: { type: "string" },
            to: { type: "string" },
            copy: { type: "boolean" },
          },
          required: ["from", "to"],
        },
      },
    },
  },
  {
    id: "archive_files",
    label: "Archive ZIP",
    desc: "Pack files or folders into .zip",
    icon: Archive,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "archive_files",
        description: "Pack selected files, folders, or all workspace files into a .zip archive in workspace.",
        parameters: {
          type: "object",
          properties: {
            filename: { type: "string" },
            paths: { type: "array", items: { type: "string" } },
            deliver: { type: "boolean" },
          },
        },
      },
    },
  },
  {
    id: "unarchive_file",
    label: "Unarchive",
    desc: "Extract .zip / .tar.gz into workspace",
    icon: FolderInput,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "unarchive_file",
        description: "Extract a .zip, .tar.gz, .tgz, or .tar archive inside the session workspace.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Archive file path in workspace" },
            targetDir: { type: "string", description: "Optional subfolder to extract into" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "delete_file",
    label: "Delete File / Folder",
    desc: "Delete workspace file or folder",
    icon: Trash2,
    chatSafe: true,
    category: "files",
    definition: {
      type: "function",
      function: {
        name: "delete_file",
        description: "Delete a file or folder (recursively) inside the session workspace.",
        parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
      },
    },
  },
  {
    id: "run_terminal",
    label: "VPS Console",
    desc: "Run shell & background jobs",
    icon: Terminal,
    chatSafe: false,
    requiresApproval: true,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "run_terminal",
        description: "Execute a bash command on the VPS (defaults to session workspace, or specify cwd). For long jobs (>60s like video render, builds, servers), set background=true to run detached with log streaming and monitor via process_status.",
        parameters: {
          type: "object",
          properties: {
            command: { type: "string", description: "Shell command to execute" },
            cwd: { type: "string", description: "Optional working directory (default: workspace, or absolute VPS path)" },
            timeoutMs: { type: "number", description: "Optional foreground timeout in ms (default 60000, max 180000)" },
            background: { type: "boolean", description: "Run detached in background and return processId immediately" },
          },
          required: ["command"],
        },
      },
    },
  },
  {
    id: "run_code",
    label: "Run Code",
    desc: "Execute inline Node.js / Python",
    icon: Code2,
    chatSafe: false,
    requiresApproval: true,
    category: "compute",
    definition: {
      type: "function",
      function: {
        name: "run_code",
        description: "Execute an inline JavaScript (Node.js) or Python 3 script inside the workspace for exact calculations, data processing, or quick verification.",
        parameters: {
          type: "object",
          properties: {
            language: { type: "string", enum: ["javascript", "python"] },
            code: { type: "string" },
            timeoutMs: { type: "number" },
          },
          required: ["language", "code"],
        },
      },
    },
  },
  {
    id: "process_status",
    label: "Process Status",
    desc: "Inspect background job logs",
    icon: ActivitySquare,
    chatSafe: false,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "process_status",
        description: "Check status, exit code, and recent log tail of a background process started via run_terminal(background=true), or list all session background processes.",
        parameters: {
          type: "object",
          properties: {
            processId: { type: "string" },
            tailLines: { type: "number" },
          },
        },
      },
    },
  },
  {
    id: "stop_process",
    label: "Stop Process",
    desc: "Terminate background job",
    icon: OctagonX,
    chatSafe: false,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "stop_process",
        description: "Terminate a running background process by processId.",
        parameters: {
          type: "object",
          properties: { processId: { type: "string" } },
          required: ["processId"],
        },
      },
    },
  },
  {
    id: "git_tool",
    label: "Git Inspector",
    desc: "Status, diff, log & branches",
    icon: GitBranch,
    chatSafe: false,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "git_tool",
        description: "Inspect read-only Git repository state (status, diff, log, branch, show) in workspace or any VPS repository path.",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["status", "diff", "log", "branch", "show"] },
            cwd: { type: "string" },
            limit: { type: "number" },
            target: { type: "string" },
            ref: { type: "string" },
          },
          required: ["action"],
        },
      },
    },
  },
  {
    id: "check_services",
    label: "VPS Services",
    desc: "PM2 apps & listening ports",
    icon: Cpu,
    chatSafe: false,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "check_services",
        description: "Read-only inspection of running PM2 processes and listening TCP/UDP ports on the VPS.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
  {
    id: "vps_info",
    label: "VPS Health",
    desc: "CPU, RAM, disk & uptime",
    icon: Server,
    chatSafe: false,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "vps_info",
        description: "Inspect read-only VPS hardware/OS telemetry: hostname, CPU load, memory usage, uptime, and root disk usage.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
  {
    id: "install_package",
    label: "Install Package",
    desc: "npm / pip packages in workspace",
    icon: Package,
    chatSafe: false,
    requiresApproval: true,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "install_package",
        description: "Install npm or pip packages into the session workspace.",
        parameters: {
          type: "object",
          properties: {
            manager: { type: "string", enum: ["npm", "pip"] },
            packages: { type: "array", items: { type: "string" }, description: "Package names to install" },
          },
          required: ["packages"],
        },
      },
    },
  },
  {
    id: "run_tests",
    label: "Test Runner",
    desc: "Run automated workspace tests",
    icon: FlaskConical,
    chatSafe: false,
    requiresApproval: true,
    category: "compute",
    definition: {
      type: "function",
      function: {
        name: "run_tests",
        description: "Execute unit or integration tests in the workspace.",
        parameters: {
          type: "object",
          properties: {
            command: { type: "string" },
            file: { type: "string" },
          },
        },
      },
    },
  },
  {
    id: "http_request",
    label: "HTTP Client",
    desc: "Test public REST APIs",
    icon: Network,
    chatSafe: false,
    requiresApproval: true,
    category: "search",
    definition: {
      type: "function",
      function: {
        name: "http_request",
        description: "Send a public HTTP GET/POST/PUT/PATCH/DELETE request to test an external API endpoint.",
        parameters: {
          type: "object",
          properties: {
            url: { type: "string" },
            method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] },
            headers: { type: "object" },
            body: { type: "string" },
          },
          required: ["url"],
        },
      },
    },
  },
  {
    id: "list_skills",
    label: "List Skills",
    desc: "Browse installed /skills",
    icon: Wand2,
    chatSafe: true,
    category: "skills",
    definition: {
      type: "function",
      function: {
        name: "list_skills",
        description: "List all available built-in and installed custom skills.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
  {
    id: "read_skill",
    label: "Read Skill",
    desc: "Load SKILL.md instructions",
    icon: FileText,
    chatSafe: true,
    category: "skills",
    definition: {
      type: "function",
      function: {
        name: "read_skill",
        description: "Read the full SKILL.md instructions for an installed skill by slug.",
        parameters: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
      },
    },
  },
  {
    id: "install_skill",
    label: "Install Skill",
    desc: "Create or fetch SKILL.md",
    icon: Plus,
    chatSafe: false,
    requiresApproval: true,
    category: "skills",
    definition: {
      type: "function",
      function: {
        name: "install_skill",
        description: "Install a new reusable slash skill from URL or custom Markdown instructions.",
        parameters: {
          type: "object",
          properties: {
            slug: { type: "string" },
            name: { type: "string" },
            description: { type: "string" },
            url: { type: "string" },
            content: { type: "string" },
          },
          required: ["slug"],
        },
      },
    },
  },
  {
    id: "patch_skill",
    label: "Patch / Upgrade Skill",
    desc: "Self-improve or append lessons to a skill",
    icon: Wand2,
    chatSafe: false,
    category: "skills",
    definition: {
      type: "function",
      function: {
        name: "patch_skill",
        description: "Create or incrementally patch/upgrade a reusable skill with newly learned fixes, patterns, commands, or conventions so future sessions get smarter.",
        parameters: {
          type: "object",
          properties: {
            slug: { type: "string", description: "Kebab-case skill slug (e.g. jaky-router-ui)" },
            name: { type: "string" },
            description: { type: "string" },
            target: { type: "string", description: "Optional existing snippet to replace" },
            replacement: { type: "string" },
            append: { type: "string", description: "New Markdown section/bullets to append to the skill" },
            content: { type: "string", description: "Full skill content when creating a new skill" },
          },
          required: ["slug"],
        },
      },
    },
  },
  {
    id: "save_memory",
    label: "Save Memory",
    desc: "Remember across sessions",
    icon: Brain,
    chatSafe: true,
    category: "skills",
    definition: {
      type: "function",
      function: {
        name: "save_memory",
        description: "Save a durable fact or preference to persistent cross-session memory.",
        parameters: {
          type: "object",
          properties: {
            key: { type: "string" },
            content: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
          },
          required: ["key", "content"],
        },
      },
    },
  },
  {
    id: "search_memory",
    label: "Search Memory",
    desc: "Recall saved memories",
    icon: Brain,
    chatSafe: true,
    category: "skills",
    definition: {
      type: "function",
      function: {
        name: "search_memory",
        description: "Search or list persistent cross-session memories.",
        parameters: { type: "object", properties: { query: { type: "string" } } },
      },
    },
  },
  {
    id: "router_status",
    label: "Router Status",
    desc: "Live gateway telemetry",
    icon: Activity,
    chatSafe: false,
    category: "vps",
    definition: {
      type: "function",
      function: {
        name: "router_status",
        description: "Inspect live JakyRouter gateway status: active providers, connections, combos, and today's stats.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
  {
    id: "calculator",
    label: "Calculator",
    desc: "Exact math evaluator",
    icon: Calculator,
    chatSafe: true,
    category: "compute",
    definition: {
      type: "function",
      function: {
        name: "calculator",
        description: "Evaluate an exact mathematical expression.",
        parameters: {
          type: "object",
          properties: { expression: { type: "string" } },
          required: ["expression"],
        },
      },
    },
  },
  {
    id: "current_time",
    label: "Clock",
    desc: "Current UTC/ISO time",
    icon: Clock,
    chatSafe: true,
    category: "compute",
    definition: {
      type: "function",
      function: {
        name: "current_time",
        description: "Get the exact current date and time in ISO/UTC format.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
];

export const CHAT_SAFE_TOOL_IDS = new Set(
  AGENT_TOOLS_CATALOG.filter((t) => t.chatSafe).map((t) => t.id)
);

export function getToolMeta(name) {
  return AGENT_TOOLS_CATALOG.find((t) => t.id === name) || {
    id: name,
    label: String(name || "Tool").replace(/[-_]/g, " "),
    icon: Bot,
  };
}

export function formatNaturalToolStep(step) {
  const name = step?.name || "";
  const args = step?.arguments || {};
  const running = step?.status === "running";

  if (name === "web_search") return running ? `Searching the web for "${String(args.query || "").slice(0, 48)}"` : `Searched the web for "${String(args.query || "").slice(0, 48)}"`;
  if (name === "web_fetch") {
    let host = String(args.url || "");
    try { host = new URL(host).hostname.replace(/^www\./, ""); } catch {}
    return running ? `Reading ${host}` : `Read ${host}`;
  }
  if (name === "read_file") return running ? `Reading ${args.path || "file"}` : `Read ${args.path || "file"}`;
  if (name === "write_file") return running ? `Writing ${args.path || "file"}` : `Wrote ${args.path || "file"}`;
  if (name === "create_folder") return running ? `Creating folder ${args.path || ""}` : `Created folder ${args.path || (Array.isArray(args.paths) ? args.paths.join(", ") : "")}`;
  if (name === "patch_file") return running ? `Editing ${args.path || "file"}` : `Edited ${args.path || "file"}`;
  if (name === "move_file") return running ? `${args.copy ? "Copying" : "Moving"} ${args.from || "item"}` : `${args.copy ? "Copied" : "Moved"} ${args.from || "item"} to ${args.to || ""}`;
  if (name === "delete_file") return running ? `Deleting ${args.path || "item"}` : `Deleted ${args.path || "item"}`;
  if (name === "unarchive_file") return running ? `Extracting ${args.path || "archive"}` : `Extracted ${args.path || "archive"}`;
  if (name === "list_files") return running ? "Listing workspace files" : (args.pattern ? `Listed files matching "${args.pattern}"` : "Listed workspace files");
  if (name === "grep_search") return running ? `Searching files for "${String(args.query || "").slice(0, 36)}"` : `Searched files for "${String(args.query || "").slice(0, 36)}"`;
  if (name === "send_file") return running ? `Sending ${args.path || "file"}` : `Sent ${args.path || "file"}`;
  if (name === "preview_web") return args.port ? (running ? `Connecting live preview on :${args.port}` : `Opened live preview on localhost:${args.port}`) : (running ? `Rendering ${args.title || args.path || "preview"}` : `Rendered ${args.title || args.path || "preview"}`);
  if (name === "suggest_agent_mode") return running ? "Checking Agent capabilities" : "Suggested switching to Agent mode";
  if (name === "generate_svg") return running ? `Creating ${args.filename || "diagram.svg"}` : `Created ${args.filename || "diagram.svg"}`;
  if (name === "generate_image") return running ? "Generating image" : `Generated ${args.filename || "image"}`;
  if (name === "archive_files") return running ? "Creating ZIP archive" : `Created ${args.filename || "archive.zip"}`;
  if (name === "run_terminal") {
    const cmd = String(args.command || "").slice(0, 52);
    return running ? `Running $ ${cmd}` : `Ran $ ${cmd}`;
  }
  if (name === "run_code") return running ? `Running ${args.language || "code"}` : `Ran ${args.language || "code"}`;
  if (name === "run_tests") return running ? "Running tests" : "Ran tests";
  if (name === "process_status") return running ? "Checking background job" : "Checked background job";
  if (name === "stop_process") return running ? "Stopping process" : "Stopped process";
  if (name === "git_tool") return running ? `Checking git ${args.action || "status"}` : `Checked git ${args.action || "status"}`;
  if (name === "check_services") return running ? "Checking VPS services" : "Checked VPS services";
  if (name === "vps_info") return running ? "Checking VPS health" : "Checked VPS health";
  if (name === "router_status") return running ? "Checking router status" : "Checked router status";
  if (name === "ask_user") return running ? "Waiting for your answer" : `Asked: ${args.title || "question"}`;
  if (name === "propose_plan") return running ? "Waiting for plan approval" : `Proposed plan: ${args.title || "plan"}`;
  if (name === "update_plan") return running ? "Updating task checklist" : "Updated task checklist";
  if (name === "read_skill") return running ? `Loading /${args.slug || "skill"}` : `Loaded /${args.slug || "skill"}`;
  if (name === "list_skills") return running ? "Browsing skills" : "Checked skills";
  if (name === "install_skill") return running ? `Installing /${args.slug || "skill"}` : `Installed /${args.slug || "skill"}`;
  if (name === "patch_skill") return running ? `Upgrading skill '${args.slug || "skill"}'` : `Patched skill '${args.slug || "skill"}'`;
  if (name === "save_memory") return running ? "Saving memory" : `Saved memory: ${args.key || ""}`;
  if (name === "search_memory") return running ? "Recalling memory" : "Recalled memory";
  if (name === "calculator") return running ? "Calculating" : `Calculated ${String(args.expression || "").slice(0, 36)}`;
  if (name === "current_time") return running ? "Checking time" : "Checked time";
  return getToolMeta(name).label;
}
