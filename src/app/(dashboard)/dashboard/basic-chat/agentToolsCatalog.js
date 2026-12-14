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
  Search,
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
  Music,
  Film,
  Globe,
  Link2,
  Activity,
  Braces,
  Calculator,
  Clock,
  Bot,
} from "lucide-react";

export const AGENT_TOOLS_CATALOG = [
  {
    id: "ask_user",
    label: "Ask User",
    desc: "Interactive structured questions",
    icon: HelpCircle,
    definition: {
      type: "function",
      function: {
        name: "ask_user",
        description: "Pause and present one or more structured interactive multiple-choice questions to the user (with clickable options, optional descriptions, recommended badge, single or multi-select, and an Other custom input). Always prefer this over plain-text A/B lists when clarifying requirements or choices.",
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
    definition: {
      type: "function",
      function: {
        name: "propose_plan",
        description: "Present a detailed execution plan to the user and wait for explicit approval or revision feedback before executing write/terminal actions (especially in Plan Mode).",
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
    id: "run_terminal",
    label: "VPS Terminal",
    desc: "Run shell & background jobs",
    icon: Terminal,
    requiresApproval: true,
    definition: {
      type: "function",
      function: {
        name: "run_terminal",
        description: "Execute a bash command on the VPS (defaults to session workspace, or specify cwd). For long jobs (>60s like video render, builds, servers), set background=true to run detached with log streaming and check progress via process_status.",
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
    id: "process_status",
    label: "Process Status",
    desc: "Inspect background job logs",
    icon: ActivitySquare,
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
    id: "vps_info",
    label: "VPS Health",
    desc: "CPU, RAM, disk & uptime",
    icon: Server,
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
    requiresApproval: true,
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
    requiresApproval: true,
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
    id: "preview_web",
    label: "Live Web Preview",
    desc: "Render interactive HTML artifact",
    icon: MonitorPlay,
    definition: {
      type: "function",
      function: {
        name: "preview_web",
        description: "Create or open an HTML/CSS/JS file in workspace and deliver an interactive live sandboxed web artifact right inside chat & Artifacts panel.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            html: { type: "string" },
            title: { type: "string" },
          },
          required: ["path"],
        },
      },
    },
  },
  {
    id: "list_files",
    label: "List Files",
    desc: "Browse workspace files",
    icon: FolderOpen,
    definition: {
      type: "function",
      function: {
        name: "list_files",
        description: "List all files stored in the current session's Agent Workspace.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
  {
    id: "find_files",
    label: "Find Files",
    desc: "Search files by filename",
    icon: Search,
    definition: {
      type: "function",
      function: {
        name: "find_files",
        description: "Find files in the workspace matching a substring or extension.",
        parameters: { type: "object", properties: { pattern: { type: "string" } } },
      },
    },
  },
  {
    id: "grep_search",
    label: "Grep Search",
    desc: "Search text/regex in files",
    icon: FileSearch,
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
    id: "read_file",
    label: "Read File",
    desc: "Read workspace file or line range",
    icon: FileText,
    definition: {
      type: "function",
      function: {
        name: "read_file",
        description: "Read the text content of a file in the Agent Workspace (supports optional startLine and endLine).",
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
    id: "write_file",
    label: "Write File",
    desc: "Create & deliver docs/code",
    icon: FilePlus2,
    requiresApproval: true,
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
    id: "patch_file",
    label: "Patch File",
    desc: "Surgical search & replace",
    icon: FilePenLine,
    requiresApproval: true,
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
    id: "delete_file",
    label: "Delete File",
    desc: "Remove workspace file",
    icon: Trash2,
    requiresApproval: true,
    definition: {
      type: "function",
      function: {
        name: "delete_file",
        description: "Delete a file from the Agent Workspace.",
        parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
      },
    },
  },
  {
    id: "send_file",
    label: "Send Media / Doc",
    desc: "Deliver workspace or VPS file",
    icon: Send,
    definition: {
      type: "function",
      function: {
        name: "send_file",
        description: "Deliver any workspace document, image, audio, video, or safely copied absolute VPS file directly into chat and the Artifacts panel.",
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
    id: "save_memory",
    label: "Save Memory",
    desc: "Remember across sessions",
    icon: Brain,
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
    id: "delete_memory",
    label: "Delete Memory",
    desc: "Forget a saved memory",
    icon: Trash2,
    definition: {
      type: "function",
      function: {
        name: "delete_memory",
        description: "Remove a memory entry by key or id.",
        parameters: { type: "object", properties: { key: { type: "string" } }, required: ["key"] },
      },
    },
  },
  {
    id: "http_request",
    label: "HTTP Client",
    desc: "Test public REST APIs",
    icon: Network,
    requiresApproval: true,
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
    definition: {
      type: "function",
      function: {
        name: "list_skills",
        description: "List all available built-in and installed custom agent skills.",
        parameters: { type: "object", properties: {} },
      },
    },
  },
  {
    id: "read_skill",
    label: "Read Skill",
    desc: "Load SKILL.md instructions",
    icon: FileText,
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
    requiresApproval: true,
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
    id: "delete_skill",
    label: "Delete Skill",
    desc: "Uninstall custom skill",
    icon: Trash2,
    requiresApproval: true,
    definition: {
      type: "function",
      function: {
        name: "delete_skill",
        description: "Uninstall a custom installed skill by slug.",
        parameters: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
      },
    },
  },
  {
    id: "generate_svg",
    label: "Generate SVG",
    desc: "Create visual diagrams",
    icon: Shapes,
    definition: {
      type: "function",
      function: {
        name: "generate_svg",
        description: "Generate a clean standalone SVG diagram, save it to workspace, and deliver inline.",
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
    id: "generate_audio",
    label: "Generate Audio",
    desc: "TTS speech or WAV clip",
    icon: Music,
    definition: {
      type: "function",
      function: {
        name: "generate_audio",
        description: "Generate an audio file (TTS or synthesized WAV clip) and deliver inline player.",
        parameters: {
          type: "object",
          properties: {
            filename: { type: "string" },
            text: { type: "string" },
            model: { type: "string" },
            voice: { type: "string" },
            frequency: { type: "number" },
            duration: { type: "number" },
          },
          required: ["filename"],
        },
      },
    },
  },
  {
    id: "generate_video",
    label: "Generate Video",
    desc: "Render MP4 clip via ffmpeg",
    icon: Film,
    definition: {
      type: "function",
      function: {
        name: "generate_video",
        description: "Render a short MP4 video clip using ffmpeg in the workspace and deliver an inline player.",
        parameters: {
          type: "object",
          properties: {
            filename: { type: "string" },
            text: { type: "string" },
            background: { type: "string" },
            duration: { type: "number" },
          },
          required: ["filename"],
        },
      },
    },
  },
  {
    id: "web_search",
    label: "Web Search",
    desc: "Live internet search",
    icon: Globe,
    definition: {
      type: "function",
      function: {
        name: "web_search",
        description: "Search the live web for recent information, news, documentation, or facts.",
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
    desc: "Read public webpages",
    icon: Link2,
    requiresApproval: true,
    definition: {
      type: "function",
      function: {
        name: "web_fetch",
        description: "Fetch and read the text content of a public http/https webpage or JSON endpoint.",
        parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
      },
    },
  },
  {
    id: "router_status",
    label: "Router Status",
    desc: "Live gateway telemetry",
    icon: Activity,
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
    id: "transform_data",
    label: "Data Parser",
    desc: "Inspect JSON / CSV data",
    icon: Braces,
    definition: {
      type: "function",
      function: {
        name: "transform_data",
        description: "Parse and summarize structured JSON or CSV text.",
        parameters: {
          type: "object",
          properties: { format: { type: "string", enum: ["json", "csv"] }, data: { type: "string" } },
          required: ["format", "data"],
        },
      },
    },
  },
  {
    id: "calculator",
    label: "Calculator",
    desc: "Exact math evaluator",
    icon: Calculator,
    definition: {
      type: "function",
      function: {
        name: "calculator",
        description: "Evaluate an exact mathematical expression.",
        parameters: { type: "object", properties: { expression: { type: "string" } }, required: ["expression"] },
      },
    },
  },
  {
    id: "current_time",
    label: "Clock",
    desc: "Current UTC/ISO time",
    icon: Clock,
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

export function getToolMeta(name) {
  return AGENT_TOOLS_CATALOG.find((t) => t.id === name) || {
    id: name,
    label: String(name || "Tool").replace(/[-_]/g, " "),
    icon: Bot,
  };
}
