import { Link } from 'react-router-dom';
import {
  Brain,
  CheckSquare,
  Cpu,
  FileText,
  FolderKanban,
  Mic,
} from 'lucide-react';

const MODULE_META = {
  memory: {
    title: 'Memory',
    phase: 'Phase 2',
    icon: Brain,
    summary:
      'Long-term memory with explicit categories, deduplication, semantic retrieval, and inspect/edit/delete controls',
    items: [
      'Categories for preferences, facts, learning progress, projects, and instructions',
      'Duplicate content hashing already migrated in SQLite',
      'Opt-in storage rules so sensitive details are never saved silently',
    ],
  },
  voice: {
    title: 'Voice',
    phase: 'Phase 3',
    icon: Mic,
    summary:
      'Browser speech-to-text input, natural text-to-speech playback, speed selection, and interruption controls',
    items: [
      'Web SpeechRecognition and SpeechSynthesis pipeline',
      'Configurable speech providers with text fallback',
      'Optional wake-word activation behind explicit permission',
    ],
  },
  documents: {
    title: 'Documents',
    phase: 'Phase 4',
    icon: FileText,
    summary:
      'Upload and query private PDF, DOCX, TXT, CSV, and image files with summaries and source-backed answers',
    items: [
      'UploadedDocument Prisma model already migrated in SQLite',
      'Private local storage with full deletion controls',
      'Paired with verified web search citations',
    ],
  },
  tasks: {
    title: 'Tasks',
    phase: 'Phase 5',
    icon: CheckSquare,
    summary:
      'Priority tasks, categorized notes, and scheduled reminders backed by verified database persistence',
    items: [
      'Task, Reminder, and Note models already migrated in SQLite',
      'Search, filters, due dates, and AI note summaries',
      'No reminder is reported scheduled until persisted',
    ],
  },
  projects: {
    title: 'Projects',
    phase: 'Phase 5',
    icon: FolderKanban,
    summary:
      'Group conversations, tasks, notes, and uploaded documents into focused private workspaces',
    items: [
      'Project relations already linked in the Prisma schema',
      'Status tracking and tags per project',
      'Pairs with developer workflows in Phase 6',
    ],
  },
  automation: {
    title: 'Automation',
    phase: 'Phase 6',
    icon: Cpu,
    summary:
      'Permission-gated Python automation service for approved Windows actions and Android companion intents',
    items: [
      'Strict action allowlist with zero arbitrary shell execution',
      'ToolExecution audit table already migrated in SQLite',
      'Global kill-switch available now in Settings',
    ],
  },
};

export function ModuleRoadmapPage({ moduleKey }) {
  const meta = MODULE_META[moduleKey] || MODULE_META.memory;
  const Icon = meta.icon;

  return (
    <div className="mx-auto max-w-3xl p-6 md:p-8">
      <div className="rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6 md:p-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#f5c518]/22 bg-[#17150f] text-[#a6a295]">
            <Icon className="h-4 w-4" strokeWidth={1.5} />
          </div>
          <span className="font-mono text-xs text-[#7c786c]">{meta.phase}</span>
        </div>

        <h1 className="mt-5 text-2xl font-medium tracking-[-0.01em] text-[#f5f3ed]">
          {meta.title}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#a6a295]">{meta.summary}</p>

        <div className="mt-6 border-t border-[#f5c518]/20 pt-6">
          <h2 className="mb-3 text-xs text-[#7c786c]">Planned scope</h2>
          <ul className="space-y-2.5 text-sm text-[#f5f3ed]">
            {meta.items.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#f5c518]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-wrap gap-2">
          <Link
            to="/leads"
            className="inline-flex h-9 items-center rounded-lg gold-btn hud-chamfer-sm px-4 text-xs transition-colors duration-150 hover:bg-[#ffcf29]"
          >
            Open Client Leads
          </Link>
          <Link
            to="/chat"
            className="inline-flex h-9 items-center rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-4 text-sm text-[#f5f3ed] transition-colors duration-150 hover:bg-[#1f1c12]"
          >
            Open chat
          </Link>
        </div>
      </div>
    </div>
  );
}
