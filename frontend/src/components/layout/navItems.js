import {
  Brain,
  CheckSquare,
  Cpu,
  FileText,
  FolderKanban,
  Home,
  MessageSquare,
  Mic,
  Send,
  Settings,
  Target,
} from 'lucide-react';

export const PRIMARY_NAV = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/leads', label: 'Find Clients', icon: Target },
  { to: '/outreach', label: 'Messages', icon: Send },
  { to: '/voice', label: 'Voice', icon: Mic },
  { to: '/chat', label: 'AI Chat', icon: MessageSquare },
  { to: '/settings', label: 'Setup', icon: Settings },
];

export const MOBILE_NAV = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/leads', label: 'Clients', icon: Target },
  { to: '/voice', label: 'Voice', icon: Mic },
  { to: '/outreach', label: 'Messages', icon: Send },
  { to: '/chat', label: 'Chat', icon: MessageSquare },
];

export const UPCOMING_NAV = [
  { to: '/memory', label: 'Memory', icon: Brain, phase: 2 },
  { to: '/documents', label: 'Documents', icon: FileText, phase: 4 },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare, phase: 5 },
  { to: '/projects', label: 'Projects', icon: FolderKanban, phase: 5 },
  { to: '/automation', label: 'Automation', icon: Cpu, phase: 6 },
];

export const ALL_NAV = [...PRIMARY_NAV, ...UPCOMING_NAV];
