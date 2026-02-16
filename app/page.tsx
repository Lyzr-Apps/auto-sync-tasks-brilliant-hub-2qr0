'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import parseLLMJson from '@/lib/jsonParser'
import { getScheduleLogs, cronToHuman, useScheduler, type Schedule, type ExecutionLog } from '@/lib/scheduler'
import { FiMail, FiHash, FiClock, FiCheck, FiAlertTriangle, FiRefreshCw, FiSettings, FiFilter, FiChevronDown, FiChevronUp, FiX, FiFlag, FiCalendar, FiArrowRight, FiPlay, FiPause, FiList, FiInbox, FiMessageSquare, FiStar, FiCheckCircle, FiCircle, FiAtSign, FiUsers } from 'react-icons/fi'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const INBOX_SCANNER_ID = '69935801955d920860b24cc8'
const STATUS_MONITOR_ID = '69935802955d920860b24cca'
const INBOX_SCHEDULE_ID = '6993580a399dfadeac37799c'
const STATUS_SCHEDULE_ID = '6993580a399dfadeac37799d'

const THEME_VARS: Record<string, string> = {
  '--background': '35 29% 95%',
  '--foreground': '30 22% 14%',
  '--card': '35 29% 92%',
  '--card-foreground': '30 22% 14%',
  '--primary': '27 61% 26%',
  '--primary-foreground': '35 29% 98%',
  '--secondary': '35 20% 88%',
  '--secondary-foreground': '30 22% 18%',
  '--accent': '43 75% 38%',
  '--accent-foreground': '35 29% 98%',
  '--destructive': '0 84% 60%',
  '--muted': '35 15% 85%',
  '--muted-foreground': '30 20% 45%',
  '--border': '27 61% 26%',
  '--input': '35 15% 75%',
  '--ring': '27 61% 26%',
  '--sidebar-bg': '35 25% 90%',
  '--sidebar-foreground': '30 22% 14%',
  '--sidebar-border': '35 20% 85%',
  '--sidebar-primary': '27 61% 26%',
  '--sidebar-accent': '35 20% 85%',
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TodoItem {
  id: string
  title: string
  description: string
  source: 'gmail' | 'slack' | string
  sender: string
  action_type: 'work_on' | 'follow_up' | 'respond_to' | string
  priority: 'high' | 'medium' | 'low' | string
  deadline: string
  status: 'pending' | 'responded' | 'done' | string
  is_ambiguous: boolean
  ambiguous_reason: string
  related_context: string
  thread_id: string
  channel_id: string
  timestamp: string
  mention_type: 'direct' | 'group' | 'general' | string
}

interface ScanSummary {
  total_scanned: number
  items_found: number
  ambiguous_count: number
  scan_timestamp: string
}

interface MonitorSummary {
  total_checked: number
  status_changes: number
  check_timestamp: string
}

interface UpdatedItem {
  item_id: string
  previous_status: string
  new_status: string
  confidence: number
  evidence: string
  last_activity: string
}

interface Filters {
  source: 'all' | 'gmail' | 'slack'
  priority: 'all' | 'high' | 'medium' | 'low'
  status: 'all' | 'pending' | 'responded' | 'done'
  mention: 'all' | 'direct' | 'group'
}

interface AppSettings {
  gmailFilters: string
  slackChannels: string
  defaultPriority: string
}

type ActiveView = 'dashboard' | 'review' | 'schedules' | 'settings'

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_ITEMS: TodoItem[] = [
  {
    id: 'td-001',
    title: 'Review Q4 budget proposal',
    description: 'Sarah shared the Q4 budget proposal and needs your review and approval by end of week. The document includes updated projections and allocation changes.',
    source: 'gmail',
    sender: 'sarah.chen@company.com',
    action_type: 'work_on',
    priority: 'high',
    deadline: '2025-12-20',
    status: 'pending',
    is_ambiguous: false,
    ambiguous_reason: '',
    related_context: 'Thread: RE: Q4 Budget - Final Draft. Previous discussion about reallocating marketing spend.',
    thread_id: 'thread_abc123',
    channel_id: '',
    timestamp: '2025-12-16T09:30:00Z',
    mention_type: 'direct',
  },
  {
    id: 'td-002',
    title: 'Follow up with design team on mockups',
    description: 'Design team was supposed to deliver homepage mockups last Friday. No update received yet.',
    source: 'slack',
    sender: 'james.miller',
    action_type: 'follow_up',
    priority: 'medium',
    deadline: '2025-12-18',
    status: 'pending',
    is_ambiguous: false,
    ambiguous_reason: '',
    related_context: 'Channel: #product-design. Last message from James: "Will try to get these done by Friday."',
    thread_id: '',
    channel_id: 'C0DESIGN01',
    timestamp: '2025-12-15T14:22:00Z',
    mention_type: 'group',
  },
  {
    id: 'td-003',
    title: 'Respond to client meeting request',
    description: 'Acme Corp wants to schedule a demo call next week to discuss enterprise features.',
    source: 'gmail',
    sender: 'david.lee@acmecorp.com',
    action_type: 'respond_to',
    priority: 'high',
    deadline: '2025-12-17',
    status: 'pending',
    is_ambiguous: false,
    ambiguous_reason: '',
    related_context: 'Subject: Demo Request - Enterprise Plan. They mentioned a team of 50+ users.',
    thread_id: 'thread_def456',
    channel_id: '',
    timestamp: '2025-12-16T08:15:00Z',
    mention_type: 'direct',
  },
  {
    id: 'td-004',
    title: 'Update API documentation',
    description: 'New endpoints were deployed last sprint. Documentation needs to be updated to reflect v2.3 changes.',
    source: 'slack',
    sender: 'lisa.wong',
    action_type: 'work_on',
    priority: 'low',
    deadline: '2025-12-22',
    status: 'responded',
    is_ambiguous: false,
    ambiguous_reason: '',
    related_context: 'Channel: #engineering. Related PR: #1247 merged on Dec 12.',
    thread_id: '',
    channel_id: 'C0ENG01',
    timestamp: '2025-12-14T11:00:00Z',
    mention_type: 'general',
  },
  {
    id: 'td-005',
    title: 'Confirm venue for team offsite',
    description: 'Need to confirm the booking for January team offsite. The venue requires 48-hour confirmation.',
    source: 'gmail',
    sender: 'ops@eventspace.com',
    action_type: 'respond_to',
    priority: 'medium',
    deadline: '2025-12-19',
    status: 'done',
    is_ambiguous: false,
    ambiguous_reason: '',
    related_context: 'Booking reference: EVT-2025-0891. 30 attendees confirmed.',
    thread_id: 'thread_ghi789',
    channel_id: '',
    timestamp: '2025-12-13T16:45:00Z',
    mention_type: 'direct',
  },
]

const SAMPLE_AMBIGUOUS_ITEMS: TodoItem[] = [
  {
    id: 'td-006',
    title: 'Marketing campaign feedback',
    description: 'Someone shared a link to a marketing campaign draft. Unclear if they need feedback, approval, or just FYI.',
    source: 'slack',
    sender: 'rachel.green',
    action_type: 'work_on',
    priority: 'medium',
    deadline: '',
    status: 'pending',
    is_ambiguous: true,
    ambiguous_reason: 'Unclear intent - could be a request for feedback, approval, or informational only. No explicit call to action found.',
    related_context: 'Channel: #marketing. Message: "Hey, check out the new campaign draft" with a link.',
    thread_id: '',
    channel_id: 'C0MKT01',
    timestamp: '2025-12-16T10:00:00Z',
    mention_type: 'group',
  },
  {
    id: 'td-007',
    title: 'Server monitoring alert',
    description: 'Automated alert about increased latency on production servers. May or may not require manual intervention.',
    source: 'gmail',
    sender: 'alerts@monitoring.internal',
    action_type: 'work_on',
    priority: 'high',
    deadline: '',
    status: 'pending',
    is_ambiguous: true,
    ambiguous_reason: 'Automated alert - could be transient spike or actual issue requiring attention. Need human judgment to classify priority.',
    related_context: 'Alert: P95 latency exceeded 500ms for 10 minutes. Previous similar alerts resolved automatically.',
    thread_id: 'thread_jkl012',
    channel_id: '',
    timestamp: '2025-12-16T07:30:00Z',
    mention_type: 'general',
  },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function hsl(v: string): string {
  return `hsl(${v})`
}

function formatTimestamp(ts: string): string {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ts
  }
}

function formatDate(ts: string): string {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return ts
  }
}

function formatFullDate(ts: string): string {
  if (!ts) return 'N/A'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return ts
  }
}

function truncate(text: string, max: number): string {
  if (!text) return ''
  if (text.length <= max) return text
  return text.slice(0, max) + '...'
}

// ---------------------------------------------------------------------------
// Sub-Components
// ---------------------------------------------------------------------------

function PriorityBadge({ priority }: { priority: string }) {
  const p = (priority ?? '').toLowerCase()
  let bg = hsl(THEME_VARS['--muted'])
  let fg = hsl(THEME_VARS['--muted-foreground'])
  if (p === 'high') {
    bg = hsl(THEME_VARS['--destructive'])
    fg = hsl(THEME_VARS['--primary-foreground'])
  } else if (p === 'medium') {
    bg = hsl(THEME_VARS['--accent'])
    fg = hsl(THEME_VARS['--accent-foreground'])
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
      style={{ backgroundColor: bg, color: fg }}
    >
      <FiFlag className="w-3 h-3" />
      {p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Unknown'}
    </span>
  )
}

function StatusBadge({ status, onClick }: { status: string; onClick?: () => void }) {
  const s = (status ?? '').toLowerCase()
  let icon = <FiCircle className="w-3.5 h-3.5" />
  let label = 'Pending'
  let color = hsl(THEME_VARS['--muted-foreground'])
  if (s === 'responded') {
    icon = <FiCheckCircle className="w-3.5 h-3.5" />
    label = 'Responded'
    color = hsl(THEME_VARS['--accent'])
  } else if (s === 'done') {
    icon = <FiCheck className="w-3.5 h-3.5" />
    label = 'Done'
    color = '#22c55e'
  }
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-colors duration-200 hover:opacity-80"
      style={{ borderColor: color, color }}
      title="Click to cycle status"
    >
      {icon}
      {label}
    </button>
  )
}

function SourceIcon({ source }: { source: string }) {
  const s = (source ?? '').toLowerCase()
  if (s === 'gmail') return <FiMail className="w-4 h-4" style={{ color: hsl(THEME_VARS['--primary']) }} title="Gmail" />
  if (s === 'slack') return <FiHash className="w-4 h-4" style={{ color: hsl(THEME_VARS['--accent']) }} title="Slack" />
  return <FiInbox className="w-4 h-4" style={{ color: hsl(THEME_VARS['--muted-foreground']) }} />
}

function MentionBadge({ mentionType }: { mentionType: string }) {
  const mt = (mentionType ?? 'general').toLowerCase()
  if (mt === 'direct') {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
        style={{ backgroundColor: 'hsl(27 61% 26% / 0.12)', color: hsl(THEME_VARS['--primary']) }}
        title="Directly tagged me"
      >
        <FiAtSign className="w-3 h-3" />
        Direct
      </span>
    )
  }
  if (mt === 'group') {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
        style={{ backgroundColor: 'hsl(43 75% 38% / 0.12)', color: hsl(THEME_VARS['--accent']) }}
        title="Tagged as a group"
      >
        <FiUsers className="w-3 h-3" />
        Group
      </span>
    )
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
      style={{ backgroundColor: hsl(THEME_VARS['--secondary']), color: hsl(THEME_VARS['--muted-foreground']) }}
      title="General mention"
    >
      <FiInbox className="w-3 h-3" />
      General
    </span>
  )
}

function AgentBadge({ name, id, isActive }: { name: string; id: string; isActive: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ backgroundColor: hsl(THEME_VARS['--secondary']) }}>
      <span
        className="w-2 h-2 rounded-full flex-shrink-0"
        style={{ backgroundColor: isActive ? '#22c55e' : hsl(THEME_VARS['--muted-foreground']) }}
      />
      <div className="flex flex-col min-w-0">
        <span className="text-xs font-medium truncate" style={{ color: hsl(THEME_VARS['--foreground']) }}>{name}</span>
        <span className="text-xs truncate" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>{id}</span>
      </div>
    </div>
  )
}

function EmptyState({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-12 h-12 rounded-full flex items-center justify-center mb-4" style={{ backgroundColor: hsl(THEME_VARS['--secondary']) }}>
        {icon}
      </div>
      <h3 className="font-serif text-lg font-semibold mb-2" style={{ color: hsl(THEME_VARS['--foreground']) }}>{title}</h3>
      <p className="text-sm max-w-md" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>{description}</p>
    </div>
  )
}

function TaskCard({
  item,
  isExpanded,
  onToggleExpand,
  onStatusChange,
}: {
  item: TodoItem
  isExpanded: boolean
  onToggleExpand: () => void
  onStatusChange: () => void
}) {
  return (
    <div
      className="rounded-lg p-4 transition-shadow duration-200 cursor-pointer border"
      style={{
        backgroundColor: hsl(THEME_VARS['--card']),
        borderColor: isExpanded ? hsl(THEME_VARS['--primary']) : hsl(THEME_VARS['--sidebar-border']),
        boxShadow: isExpanded ? '0 4px 12px rgba(0,0,0,0.1)' : '0 1px 3px rgba(0,0,0,0.06)',
      }}
      onClick={onToggleExpand}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <SourceIcon source={item.source} />
          <h4
            className="font-serif font-semibold text-sm truncate"
            style={{ color: hsl(THEME_VARS['--card-foreground']), letterSpacing: '0.01em' }}
            title={item.title}
          >
            {item.title || 'Untitled'}
          </h4>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <PriorityBadge priority={item.priority} />
          {isExpanded ? (
            <FiChevronUp className="w-4 h-4" style={{ color: hsl(THEME_VARS['--muted-foreground']) }} />
          ) : (
            <FiChevronDown className="w-4 h-4" style={{ color: hsl(THEME_VARS['--muted-foreground']) }} />
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap mb-2">
        <span className="text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
          From: <span className="font-medium" style={{ color: hsl(THEME_VARS['--foreground']) }}>{item.sender || 'Unknown'}</span>
        </span>
        {item.deadline && (
          <span className="inline-flex items-center gap-1 text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
            <FiCalendar className="w-3 h-3" />
            {formatDate(item.deadline)}
          </span>
        )}
        <MentionBadge mentionType={item.mention_type} />
        <div onClick={(e) => e.stopPropagation()}>
          <StatusBadge status={item.status} onClick={onStatusChange} />
        </div>
      </div>

      {!isExpanded && item.related_context && (
        <p className="text-xs mt-1 leading-relaxed" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
          {truncate(item.related_context, 100)}
        </p>
      )}

      {isExpanded && (
        <div className="mt-3 pt-3 space-y-3" style={{ borderTop: `1px solid ${hsl(THEME_VARS['--sidebar-border'])}` }}>
          {item.description && (
            <div>
              <span className="text-xs font-medium uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Description</span>
              <p className="text-sm mt-1 leading-relaxed" style={{ color: hsl(THEME_VARS['--card-foreground']), lineHeight: '1.65' }}>{item.description}</p>
            </div>
          )}
          {item.related_context && (
            <div>
              <span className="text-xs font-medium uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Context</span>
              <p className="text-sm mt-1 leading-relaxed" style={{ color: hsl(THEME_VARS['--card-foreground']), lineHeight: '1.65' }}>{item.related_context}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-4 text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
            {item.thread_id && <span>Thread: {item.thread_id}</span>}
            {item.channel_id && <span>Channel: {item.channel_id}</span>}
            {item.timestamp && <span>Received: {formatTimestamp(item.timestamp)}</span>}
            {item.id && <span>ID: {item.id}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

function FilterBar({ filters, onFilterChange }: { filters: Filters; onFilterChange: (f: Filters) => void }) {
  const selectStyle: React.CSSProperties = {
    backgroundColor: hsl(THEME_VARS['--card']),
    borderColor: hsl(THEME_VARS['--sidebar-border']),
    color: hsl(THEME_VARS['--foreground']),
    borderRadius: '0.5rem',
  }
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <FiFilter className="w-4 h-4" style={{ color: hsl(THEME_VARS['--muted-foreground']) }} />
      <select
        className="text-sm border px-3 py-1.5 outline-none"
        style={selectStyle}
        value={filters.source}
        onChange={(e) => onFilterChange({ ...filters, source: e.target.value as Filters['source'] })}
      >
        <option value="all">All Sources</option>
        <option value="gmail">Gmail</option>
        <option value="slack">Slack</option>
      </select>
      <select
        className="text-sm border px-3 py-1.5 outline-none"
        style={selectStyle}
        value={filters.priority}
        onChange={(e) => onFilterChange({ ...filters, priority: e.target.value as Filters['priority'] })}
      >
        <option value="all">All Priorities</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <select
        className="text-sm border px-3 py-1.5 outline-none"
        style={selectStyle}
        value={filters.status}
        onChange={(e) => onFilterChange({ ...filters, status: e.target.value as Filters['status'] })}
      >
        <option value="all">All Statuses</option>
        <option value="pending">Pending</option>
        <option value="responded">Responded</option>
        <option value="done">Done</option>
      </select>
      <select
        className="text-sm border px-3 py-1.5 outline-none"
        style={selectStyle}
        value={filters.mention}
        onChange={(e) => onFilterChange({ ...filters, mention: e.target.value as Filters['mention'] })}
      >
        <option value="all">All Mentions</option>
        <option value="direct">Tagged Me Directly</option>
        <option value="group">General / Group</option>
      </select>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export default function Page() {
  // --- View ---
  const [activeView, setActiveView] = useState<ActiveView>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  // --- Data ---
  const [items, setItems] = useState<TodoItem[]>([])
  const [ambiguousItems, setAmbiguousItems] = useState<TodoItem[]>([])
  const [scanSummary, setScanSummary] = useState<ScanSummary | null>(null)
  const [monitorSummary, setMonitorSummary] = useState<MonitorSummary | null>(null)
  const [lastUpdates, setLastUpdates] = useState<UpdatedItem[]>([])

  // --- UI State ---
  const [isScanning, setIsScanning] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>({ source: 'all', priority: 'all', status: 'all', mention: 'all' })
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null)
  const [selectedReviewItems, setSelectedReviewItems] = useState<string[]>([])
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  // --- Settings ---
  const [settings, setSettings] = useState<AppSettings>({
    gmailFilters: '',
    slackChannels: '',
    defaultPriority: 'medium',
  })

  // --- Sample Data Toggle ---
  const [showSampleData, setShowSampleData] = useState(false)

  // --- Schedules ---
  const { schedules, loading: schedulesLoading, error: schedulesError, fetchSchedules, toggleSchedule } = useScheduler()
  const [scheduleLogs, setScheduleLogs] = useState<ExecutionLog[]>([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null)

  // --- Derived data ---
  const displayItems = showSampleData && items.length === 0 ? SAMPLE_ITEMS : items
  const displayAmbiguous = showSampleData && ambiguousItems.length === 0 ? SAMPLE_AMBIGUOUS_ITEMS : ambiguousItems

  const filteredItems = useMemo(() => {
    return displayItems.filter((item) => {
      if (filters.source !== 'all' && (item.source ?? '').toLowerCase() !== filters.source) return false
      if (filters.priority !== 'all' && (item.priority ?? '').toLowerCase() !== filters.priority) return false
      if (filters.status !== 'all' && (item.status ?? '').toLowerCase() !== filters.status) return false
      if (filters.mention !== 'all') {
        const mt = (item.mention_type ?? 'general').toLowerCase()
        if (filters.mention === 'direct' && mt !== 'direct') return false
        if (filters.mention === 'group' && mt !== 'group' && mt !== 'general') return false
      }
      return true
    })
  }, [displayItems, filters])

  const workOnItems = useMemo(() => filteredItems.filter((i) => (i.action_type ?? '').toLowerCase() === 'work_on'), [filteredItems])
  const followUpItems = useMemo(() => filteredItems.filter((i) => (i.action_type ?? '').toLowerCase() === 'follow_up'), [filteredItems])
  const respondToItems = useMemo(() => filteredItems.filter((i) => (i.action_type ?? '').toLowerCase() === 'respond_to'), [filteredItems])

  const pendingCount = displayItems.filter((i) => (i.status ?? '').toLowerCase() === 'pending').length
  const highPriorityCount = displayItems.filter((i) => (i.priority ?? '').toLowerCase() === 'high' && (i.status ?? '').toLowerCase() !== 'done').length

  // --- Clear messages after delay ---
  useEffect(() => {
    if (errorMessage) {
      const t = setTimeout(() => setErrorMessage(null), 6000)
      return () => clearTimeout(t)
    }
  }, [errorMessage])

  useEffect(() => {
    if (successMessage) {
      const t = setTimeout(() => setSuccessMessage(null), 4000)
      return () => clearTimeout(t)
    }
  }, [successMessage])

  // --- Load schedules on mount ---
  useEffect(() => {
    fetchSchedules()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --- Agent Calls ---
  const handleSyncNow = useCallback(async () => {
    setIsScanning(true)
    setActiveAgentId(INBOX_SCANNER_ID)
    setErrorMessage(null)
    setSuccessMessage(null)
    try {
      const settingsContext =
        settings.gmailFilters || settings.slackChannels
          ? ` Focus on: ${settings.gmailFilters ? 'Gmail filters: ' + settings.gmailFilters : ''} ${settings.slackChannels ? 'Slack channels: ' + settings.slackChannels : ''}`
          : ''
      const message = `Scan my Gmail inbox and Slack channels for new actionable items. Extract all to-do items, follow-ups, and items requiring response. For each item provide structured JSON with: id, title, description, source (gmail or slack), sender, action_type (work_on, follow_up, or respond_to), priority (high, medium, or low), deadline, status (pending), is_ambiguous (boolean), ambiguous_reason, related_context, thread_id, channel_id, timestamp, mention_type. For mention_type, classify as: "direct" if the message specifically mentions or tags me by name/@handle, "group" if it tags a group/team/channel broadly, or "general" if it is a general announcement or FYI with no specific tagging. Return a JSON object with "items" array and "scan_summary" object containing total_scanned, items_found, ambiguous_count, scan_timestamp.${settingsContext}`

      const result = await callAIAgent(message, INBOX_SCANNER_ID)
      if (result.success && result.response) {
        let parsed = result.response.result
        if (typeof parsed === 'string') {
          parsed = parseLLMJson(parsed)
        }
        const allItems: TodoItem[] = Array.isArray(parsed?.items) ? parsed.items : []
        const clearItems = allItems.filter((item: TodoItem) => !item.is_ambiguous)
        const flaggedItems = allItems.filter((item: TodoItem) => item.is_ambiguous)
        setItems((prev) => {
          const existingIds = new Set(prev.map((p) => p.id))
          const newItems = clearItems.filter((ci: TodoItem) => !existingIds.has(ci.id))
          return [...prev, ...newItems]
        })
        setAmbiguousItems((prev) => {
          const existingIds = new Set(prev.map((p) => p.id))
          const newItems = flaggedItems.filter((fi: TodoItem) => !existingIds.has(fi.id))
          return [...prev, ...newItems]
        })
        const summary: ScanSummary = {
          total_scanned: parsed?.scan_summary?.total_scanned ?? 0,
          items_found: parsed?.scan_summary?.items_found ?? allItems.length,
          ambiguous_count: parsed?.scan_summary?.ambiguous_count ?? flaggedItems.length,
          scan_timestamp: parsed?.scan_summary?.scan_timestamp ?? new Date().toISOString(),
        }
        setScanSummary(summary)
        setLastSyncTime(summary.scan_timestamp)
        setSuccessMessage(`Scan complete: ${summary.items_found} items found, ${summary.ambiguous_count} need review.`)
      } else {
        setErrorMessage(result?.error ?? result?.response?.message ?? 'Failed to scan inbox. Please try again.')
      }
    } catch {
      setErrorMessage('Network error during scan. Please check your connection.')
    }
    setIsScanning(false)
    setActiveAgentId(null)
  }, [settings])

  const handleRefreshStatus = useCallback(async () => {
    const pendingItems = items.filter((i) => (i.status ?? '').toLowerCase() === 'pending' || (i.status ?? '').toLowerCase() === 'responded')
    if (pendingItems.length === 0) {
      setErrorMessage('No pending or responded items to check.')
      return
    }
    setIsRefreshing(true)
    setActiveAgentId(STATUS_MONITOR_ID)
    setErrorMessage(null)
    setSuccessMessage(null)
    try {
      const itemsList = pendingItems
        .map((i) => `- ID: ${i.id}, Title: ${i.title}, Source: ${i.source}, Thread/Channel: ${i.thread_id || i.channel_id || 'N/A'}`)
        .join('\n')
      const message = `Check the following pending to-do items for status updates. Monitor Gmail threads and Slack conversations for user responses. Update statuses from Pending to Responded or Done as appropriate. Return JSON with "updated_items" array (each with item_id, previous_status, new_status, confidence, evidence, last_activity) and "monitor_summary" object (total_checked, status_changes, check_timestamp).\n\nItems to check:\n${itemsList}`

      const result = await callAIAgent(message, STATUS_MONITOR_ID)
      if (result.success && result.response) {
        let parsed = result.response.result
        if (typeof parsed === 'string') {
          parsed = parseLLMJson(parsed)
        }
        const updates: UpdatedItem[] = Array.isArray(parsed?.updated_items) ? parsed.updated_items : []
        if (updates.length > 0) {
          setItems((prev) =>
            prev.map((item) => {
              const update = updates.find((u: UpdatedItem) => u.item_id === item.id)
              if (update?.new_status) {
                return { ...item, status: update.new_status }
              }
              return item
            })
          )
          setLastUpdates(updates)
        }
        const mSummary: MonitorSummary = {
          total_checked: parsed?.monitor_summary?.total_checked ?? pendingItems.length,
          status_changes: parsed?.monitor_summary?.status_changes ?? updates.length,
          check_timestamp: parsed?.monitor_summary?.check_timestamp ?? new Date().toISOString(),
        }
        setMonitorSummary(mSummary)
        setSuccessMessage(`Status refresh complete: ${mSummary.status_changes} updates detected.`)
      } else {
        setErrorMessage(result?.error ?? result?.response?.message ?? 'Failed to refresh status.')
      }
    } catch {
      setErrorMessage('Network error during status refresh.')
    }
    setIsRefreshing(false)
    setActiveAgentId(null)
  }, [items])

  // --- Status cycling ---
  const cycleStatus = useCallback((itemId: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item
        const s = (item.status ?? '').toLowerCase()
        if (s === 'pending') return { ...item, status: 'responded' }
        if (s === 'responded') return { ...item, status: 'done' }
        return { ...item, status: 'pending' }
      })
    )
  }, [])

  // --- Review actions ---
  const acceptReviewItem = useCallback((itemId: string, actionType: string) => {
    setAmbiguousItems((prev) => {
      const item = prev.find((i) => i.id === itemId)
      if (item) {
        setItems((pi) => [...pi, { ...item, is_ambiguous: false, action_type: actionType }])
      }
      return prev.filter((i) => i.id !== itemId)
    })
    setSelectedReviewItems((prev) => prev.filter((id) => id !== itemId))
  }, [])

  const dismissReviewItem = useCallback((itemId: string) => {
    setAmbiguousItems((prev) => prev.filter((i) => i.id !== itemId))
    setSelectedReviewItems((prev) => prev.filter((id) => id !== itemId))
  }, [])

  const toggleReviewSelect = useCallback((itemId: string) => {
    setSelectedReviewItems((prev) => (prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]))
  }, [])

  const selectAllReview = useCallback(() => {
    setSelectedReviewItems(displayAmbiguous.map((i) => i.id))
  }, [displayAmbiguous])

  const dismissSelected = useCallback(() => {
    setAmbiguousItems((prev) => prev.filter((i) => !selectedReviewItems.includes(i.id)))
    setSelectedReviewItems([])
  }, [selectedReviewItems])

  // --- Schedule logs ---
  const loadScheduleLogs = useCallback(async (scheduleId: string) => {
    if (!scheduleId) return
    setLogsLoading(true)
    setSelectedScheduleId(scheduleId)
    try {
      const result = await getScheduleLogs(scheduleId, { limit: 10 })
      if (result.success) {
        setScheduleLogs(Array.isArray(result.executions) ? result.executions : [])
      }
    } catch {
      setScheduleLogs([])
    }
    setLogsLoading(false)
  }, [])

  const handleToggleSchedule = useCallback(async (schedule: Schedule) => {
    const result = await toggleSchedule(schedule)
    if (result.success) {
      await fetchSchedules()
      setSuccessMessage(`Schedule ${schedule.is_active ? 'paused' : 'resumed'} successfully.`)
    } else {
      setErrorMessage(result?.error ?? 'Failed to toggle schedule.')
      await fetchSchedules()
    }
  }, [toggleSchedule, fetchSchedules])

  // --- Nav items ---
  const navItems: { key: ActiveView; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'dashboard', label: 'Dashboard', icon: <FiInbox className="w-5 h-5" /> },
    { key: 'review', label: 'Review Queue', icon: <FiAlertTriangle className="w-5 h-5" />, badge: displayAmbiguous.length },
    { key: 'schedules', label: 'Schedules', icon: <FiClock className="w-5 h-5" /> },
    { key: 'settings', label: 'Settings', icon: <FiSettings className="w-5 h-5" /> },
  ]

  // --- Render ---
  return (
    <div
      className="flex h-screen overflow-hidden"
      style={
        Object.fromEntries(
          Object.entries(THEME_VARS).map(([k, v]) => [k, v])
        ) as React.CSSProperties
      }
    >
      {/* Sidebar */}
      <aside
        className={`flex-shrink-0 flex flex-col border-r transition-all duration-300 ${sidebarOpen ? 'w-64' : 'w-0 overflow-hidden'}`}
        style={{
          backgroundColor: hsl(THEME_VARS['--sidebar-bg']),
          borderColor: hsl(THEME_VARS['--sidebar-border']),
        }}
      >
        {/* App title */}
        <div className="px-5 pt-6 pb-4">
          <h1
            className="font-serif text-xl font-semibold"
            style={{ color: hsl(THEME_VARS['--sidebar-primary']), letterSpacing: '0.01em' }}
          >
            Smart To-Do Sync
          </h1>
          <p className="text-xs mt-1" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
            Unified inbox task manager
          </p>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-2 space-y-1">
          {navItems.map((nav) => {
            const isActive = activeView === nav.key
            return (
              <button
                key={nav.key}
                onClick={() => setActiveView(nav.key)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-200"
                style={{
                  backgroundColor: isActive ? hsl(THEME_VARS['--sidebar-accent']) : 'transparent',
                  color: isActive ? hsl(THEME_VARS['--sidebar-primary']) : hsl(THEME_VARS['--sidebar-foreground']),
                }}
              >
                {nav.icon}
                <span className="flex-1 text-left">{nav.label}</span>
                {(nav.badge ?? 0) > 0 && (
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-semibold"
                    style={{ backgroundColor: hsl(THEME_VARS['--destructive']), color: hsl(THEME_VARS['--primary-foreground']) }}
                  >
                    {nav.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Stats */}
        <div className="px-4 pb-3 space-y-2">
          <div className="rounded-lg p-3" style={{ backgroundColor: hsl(THEME_VARS['--secondary']) }}>
            <div className="flex justify-between text-xs mb-1" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
              <span>Pending</span>
              <span className="font-semibold" style={{ color: hsl(THEME_VARS['--foreground']) }}>{pendingCount}</span>
            </div>
            <div className="flex justify-between text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
              <span>High Priority</span>
              <span className="font-semibold" style={{ color: hsl(THEME_VARS['--destructive']) }}>{highPriorityCount}</span>
            </div>
          </div>
        </div>

        {/* Agent info */}
        <div className="px-4 pb-4 space-y-2">
          <span className="text-xs font-medium uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
            Agents
          </span>
          <AgentBadge name="Inbox Scanner" id={INBOX_SCANNER_ID} isActive={activeAgentId === INBOX_SCANNER_ID} />
          <AgentBadge name="Status Monitor" id={STATUS_MONITOR_ID} isActive={activeAgentId === STATUS_MONITOR_ID} />
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden" style={{ backgroundColor: hsl(THEME_VARS['--background']) }}>
        {/* Top bar */}
        <header
          className="flex items-center justify-between px-6 py-3 border-b flex-shrink-0"
          style={{ borderColor: hsl(THEME_VARS['--sidebar-border']), backgroundColor: hsl(THEME_VARS['--card']) }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-1.5 rounded-md transition-colors hover:opacity-70"
              style={{ color: hsl(THEME_VARS['--foreground']) }}
            >
              <FiList className="w-5 h-5" />
            </button>
            <h2 className="font-serif text-lg font-semibold" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
              {activeView === 'dashboard' && 'Dashboard'}
              {activeView === 'review' && 'Review Queue'}
              {activeView === 'schedules' && 'Schedule Management'}
              {activeView === 'settings' && 'Settings'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {/* Sample data toggle */}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs font-medium" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Sample Data</span>
              <div
                className="relative w-9 h-5 rounded-full transition-colors duration-200 cursor-pointer"
                style={{ backgroundColor: showSampleData ? hsl(THEME_VARS['--primary']) : hsl(THEME_VARS['--input']) }}
                onClick={() => setShowSampleData(!showSampleData)}
              >
                <div
                  className="absolute top-0.5 w-4 h-4 rounded-full shadow transition-transform duration-200"
                  style={{
                    backgroundColor: hsl(THEME_VARS['--primary-foreground']),
                    transform: showSampleData ? 'translateX(18px)' : 'translateX(2px)',
                  }}
                />
              </div>
            </label>
            {lastSyncTime && (
              <span className="text-xs hidden md:inline" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                Last synced: {formatTimestamp(lastSyncTime)}
              </span>
            )}
          </div>
        </header>

        {/* Status messages */}
        {errorMessage && (
          <div
            className="mx-6 mt-3 px-4 py-2 rounded-lg flex items-center gap-2 text-sm"
            style={{ backgroundColor: 'hsl(0 84% 95%)', color: hsl(THEME_VARS['--destructive']), border: `1px solid ${hsl(THEME_VARS['--destructive'])}` }}
          >
            <FiAlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)}><FiX className="w-4 h-4" /></button>
          </div>
        )}
        {successMessage && (
          <div
            className="mx-6 mt-3 px-4 py-2 rounded-lg flex items-center gap-2 text-sm"
            style={{ backgroundColor: 'hsl(140 50% 95%)', color: '#16a34a', border: '1px solid #16a34a' }}
          >
            <FiCheckCircle className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{successMessage}</span>
            <button onClick={() => setSuccessMessage(null)}><FiX className="w-4 h-4" /></button>
          </div>
        )}

        {/* Content area */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* ========== DASHBOARD ========== */}
          {activeView === 'dashboard' && (
            <div className="space-y-5">
              {/* Action bar */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={handleSyncNow}
                  disabled={isScanning}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 shadow-sm hover:shadow-md disabled:opacity-60"
                  style={{ backgroundColor: hsl(THEME_VARS['--primary']), color: hsl(THEME_VARS['--primary-foreground']) }}
                >
                  <FiRefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
                  {isScanning ? 'Scanning...' : 'Sync Now'}
                </button>
                <button
                  onClick={handleRefreshStatus}
                  disabled={isRefreshing || items.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 border shadow-sm hover:shadow-md disabled:opacity-60"
                  style={{ borderColor: hsl(THEME_VARS['--primary']), color: hsl(THEME_VARS['--primary']), backgroundColor: 'transparent' }}
                >
                  <FiCheckCircle className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  {isRefreshing ? 'Refreshing...' : 'Refresh Status'}
                </button>
                {(isScanning || isRefreshing) && (
                  <span className="text-xs" style={{ color: hsl(THEME_VARS['--accent']) }}>
                    {isScanning ? 'Scanning inbox and channels...' : 'Checking item statuses...'}
                  </span>
                )}
              </div>

              {/* Scan summary cards */}
              {scanSummary && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg p-4 border" style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}>
                    <span className="text-xs uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Total Scanned</span>
                    <p className="font-serif text-2xl font-semibold mt-1" style={{ color: hsl(THEME_VARS['--foreground']) }}>{scanSummary.total_scanned}</p>
                  </div>
                  <div className="rounded-lg p-4 border" style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}>
                    <span className="text-xs uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Items Found</span>
                    <p className="font-serif text-2xl font-semibold mt-1" style={{ color: hsl(THEME_VARS['--primary']) }}>{scanSummary.items_found}</p>
                  </div>
                  <div className="rounded-lg p-4 border" style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}>
                    <span className="text-xs uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Needs Review</span>
                    <p className="font-serif text-2xl font-semibold mt-1" style={{ color: hsl(THEME_VARS['--destructive']) }}>{scanSummary.ambiguous_count}</p>
                  </div>
                </div>
              )}

              {/* Monitor summary */}
              {monitorSummary && (
                <div
                  className="rounded-lg p-3 flex items-center gap-4 text-sm border"
                  style={{ backgroundColor: hsl(THEME_VARS['--secondary']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}
                >
                  <FiCheckCircle className="w-4 h-4" style={{ color: '#22c55e' }} />
                  <span style={{ color: hsl(THEME_VARS['--foreground']) }}>
                    Last status check: {monitorSummary.total_checked} items checked, {monitorSummary.status_changes} changed
                  </span>
                  <span className="text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                    {formatTimestamp(monitorSummary.check_timestamp)}
                  </span>
                </div>
              )}

              {/* Filter bar */}
              <FilterBar filters={filters} onFilterChange={setFilters} />

              {/* Three column layout */}
              {filteredItems.length === 0 ? (
                <EmptyState
                  icon={<FiInbox className="w-6 h-6" style={{ color: hsl(THEME_VARS['--muted-foreground']) }} />}
                  title="No items yet"
                  description={showSampleData ? 'No items match the current filters. Try adjusting your filter settings.' : 'Click "Sync Now" to scan your Gmail inbox and Slack channels for actionable items. You can also enable "Sample Data" to see how tasks appear.'}
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {/* Work On */}
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <FiStar className="w-4 h-4" style={{ color: hsl(THEME_VARS['--primary']) }} />
                      <h3 className="font-serif text-sm font-semibold uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--primary']) }}>
                        Work On
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: hsl(THEME_VARS['--secondary']), color: hsl(THEME_VARS['--muted-foreground']) }}>
                        {workOnItems.length}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {workOnItems.length === 0 ? (
                        <p className="text-xs py-4 text-center" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>No work items</p>
                      ) : (
                        workOnItems.map((item) => (
                          <TaskCard
                            key={item.id}
                            item={item}
                            isExpanded={expandedItemId === item.id}
                            onToggleExpand={() => setExpandedItemId(expandedItemId === item.id ? null : item.id)}
                            onStatusChange={() => cycleStatus(item.id)}
                          />
                        ))
                      )}
                    </div>
                  </div>

                  {/* Follow Up */}
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <FiClock className="w-4 h-4" style={{ color: hsl(THEME_VARS['--accent']) }} />
                      <h3 className="font-serif text-sm font-semibold uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--accent']) }}>
                        Follow Up
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: hsl(THEME_VARS['--secondary']), color: hsl(THEME_VARS['--muted-foreground']) }}>
                        {followUpItems.length}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {followUpItems.length === 0 ? (
                        <p className="text-xs py-4 text-center" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>No follow-up items</p>
                      ) : (
                        followUpItems.map((item) => (
                          <TaskCard
                            key={item.id}
                            item={item}
                            isExpanded={expandedItemId === item.id}
                            onToggleExpand={() => setExpandedItemId(expandedItemId === item.id ? null : item.id)}
                            onStatusChange={() => cycleStatus(item.id)}
                          />
                        ))
                      )}
                    </div>
                  </div>

                  {/* Respond To */}
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <FiMessageSquare className="w-4 h-4" style={{ color: hsl(THEME_VARS['--destructive']) }} />
                      <h3 className="font-serif text-sm font-semibold uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--destructive']) }}>
                        Respond To
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: hsl(THEME_VARS['--secondary']), color: hsl(THEME_VARS['--muted-foreground']) }}>
                        {respondToItems.length}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {respondToItems.length === 0 ? (
                        <p className="text-xs py-4 text-center" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>No items to respond to</p>
                      ) : (
                        respondToItems.map((item) => (
                          <TaskCard
                            key={item.id}
                            item={item}
                            isExpanded={expandedItemId === item.id}
                            onToggleExpand={() => setExpandedItemId(expandedItemId === item.id ? null : item.id)}
                            onStatusChange={() => cycleStatus(item.id)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Recent status updates */}
              {lastUpdates.length > 0 && (
                <div className="mt-6">
                  <h3 className="font-serif text-sm font-semibold uppercase tracking-wider mb-3" style={{ color: hsl(THEME_VARS['--foreground']) }}>
                    Recent Status Updates
                  </h3>
                  <div className="space-y-2">
                    {lastUpdates.map((u, idx) => (
                      <div
                        key={`update-${u.item_id ?? idx}`}
                        className="flex items-center gap-3 rounded-lg p-3 text-sm border"
                        style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}
                      >
                        <FiArrowRight className="w-4 h-4 flex-shrink-0" style={{ color: hsl(THEME_VARS['--accent']) }} />
                        <div className="flex-1 min-w-0">
                          <span className="font-medium" style={{ color: hsl(THEME_VARS['--foreground']) }}>{u.item_id ?? 'Unknown'}</span>
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>{' '}{u.previous_status ?? '?'} &rarr; {u.new_status ?? '?'}</span>
                          {(u.confidence ?? 0) > 0 && (
                            <span className="ml-2 text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: hsl(THEME_VARS['--secondary']), color: hsl(THEME_VARS['--muted-foreground']) }}>
                              {Math.round((u.confidence ?? 0) * 100)}% confidence
                            </span>
                          )}
                        </div>
                        {u.evidence && (
                          <span className="text-xs hidden md:inline truncate max-w-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                            {truncate(u.evidence, 80)}
                          </span>
                        )}
                        {u.last_activity && (
                          <span className="text-xs hidden lg:inline" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                            {formatTimestamp(u.last_activity)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========== REVIEW QUEUE ========== */}
          {activeView === 'review' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <p className="text-sm" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                    {displayAmbiguous.length} item{displayAmbiguous.length !== 1 ? 's' : ''} flagged for manual review
                  </p>
                </div>
                {displayAmbiguous.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={selectAllReview}
                      className="text-xs px-3 py-1.5 rounded-lg border transition-colors hover:opacity-80"
                      style={{ borderColor: hsl(THEME_VARS['--sidebar-border']), color: hsl(THEME_VARS['--foreground']) }}
                    >
                      Select All
                    </button>
                    {selectedReviewItems.length > 0 && (
                      <button
                        onClick={dismissSelected}
                        className="text-xs px-3 py-1.5 rounded-lg transition-colors"
                        style={{ backgroundColor: hsl(THEME_VARS['--destructive']), color: hsl(THEME_VARS['--primary-foreground']) }}
                      >
                        Dismiss Selected ({selectedReviewItems.length})
                      </button>
                    )}
                  </div>
                )}
              </div>

              {displayAmbiguous.length === 0 ? (
                <EmptyState
                  icon={<FiCheckCircle className="w-6 h-6" style={{ color: '#22c55e' }} />}
                  title="Review queue is clear"
                  description="No ambiguous items need your attention. New items will appear here after scanning."
                />
              ) : (
                <div className="space-y-4">
                  {displayAmbiguous.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg p-5 border transition-shadow duration-200"
                      style={{
                        backgroundColor: hsl(THEME_VARS['--card']),
                        borderColor: selectedReviewItems.includes(item.id) ? hsl(THEME_VARS['--primary']) : hsl(THEME_VARS['--sidebar-border']),
                        boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                      }}
                    >
                      {/* Header */}
                      <div className="flex items-start gap-3 mb-3">
                        <input
                          type="checkbox"
                          checked={selectedReviewItems.includes(item.id)}
                          onChange={() => toggleReviewSelect(item.id)}
                          className="mt-1 w-4 h-4 rounded cursor-pointer"
                          style={{ accentColor: hsl(THEME_VARS['--primary']) }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <SourceIcon source={item.source} />
                            <h4 className="font-serif font-semibold text-base" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                              {item.title || 'Untitled'}
                            </h4>
                            <PriorityBadge priority={item.priority} />
                          </div>
                          <p className="text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                            From: {item.sender || 'Unknown'} {item.timestamp ? ` | ${formatTimestamp(item.timestamp)}` : ''}
                          </p>
                        </div>
                      </div>

                      {/* Description */}
                      {item.description && (
                        <p className="text-sm mb-3 leading-relaxed" style={{ color: hsl(THEME_VARS['--card-foreground']), lineHeight: '1.65' }}>
                          {item.description}
                        </p>
                      )}

                      {/* Ambiguous reason */}
                      <div
                        className="rounded-lg p-3 mb-3 flex items-start gap-2"
                        style={{ backgroundColor: 'hsl(43 75% 95%)', border: `1px solid ${hsl(THEME_VARS['--accent'])}` }}
                      >
                        <FiAlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: hsl(THEME_VARS['--accent']) }} />
                        <div>
                          <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--accent']) }}>
                            Why flagged
                          </span>
                          <p className="text-sm mt-0.5" style={{ color: hsl(THEME_VARS['--foreground']) }}>
                            {item.ambiguous_reason || 'Reason not provided'}
                          </p>
                        </div>
                      </div>

                      {/* Context */}
                      {item.related_context && (
                        <p className="text-xs mb-4" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                          Context: {item.related_context}
                        </p>
                      )}

                      {/* Metadata */}
                      <div className="flex flex-wrap gap-3 text-xs mb-4" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                        {item.thread_id && <span>Thread: {item.thread_id}</span>}
                        {item.channel_id && <span>Channel: {item.channel_id}</span>}
                        {item.id && <span>ID: {item.id}</span>}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium mr-1" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Accept as:</span>
                        <button
                          onClick={() => acceptReviewItem(item.id, 'work_on')}
                          className="text-xs px-3 py-1.5 rounded-lg font-medium transition-all hover:shadow-sm"
                          style={{ backgroundColor: hsl(THEME_VARS['--primary']), color: hsl(THEME_VARS['--primary-foreground']) }}
                        >
                          Work On
                        </button>
                        <button
                          onClick={() => acceptReviewItem(item.id, 'follow_up')}
                          className="text-xs px-3 py-1.5 rounded-lg font-medium transition-all hover:shadow-sm"
                          style={{ backgroundColor: hsl(THEME_VARS['--accent']), color: hsl(THEME_VARS['--accent-foreground']) }}
                        >
                          Follow Up
                        </button>
                        <button
                          onClick={() => acceptReviewItem(item.id, 'respond_to')}
                          className="text-xs px-3 py-1.5 rounded-lg font-medium border transition-all hover:shadow-sm"
                          style={{ borderColor: hsl(THEME_VARS['--primary']), color: hsl(THEME_VARS['--primary']) }}
                        >
                          Respond To
                        </button>
                        <div className="flex-1" />
                        <button
                          onClick={() => dismissReviewItem(item.id)}
                          className="text-xs px-3 py-1.5 rounded-lg font-medium transition-colors hover:opacity-80"
                          style={{ color: hsl(THEME_VARS['--destructive']) }}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========== SCHEDULES ========== */}
          {activeView === 'schedules' && (
            <div className="space-y-5">
              <div className="flex items-center gap-3 mb-2">
                <button
                  onClick={() => fetchSchedules()}
                  disabled={schedulesLoading}
                  className="inline-flex items-center gap-2 text-sm px-3 py-1.5 rounded-lg border transition-colors"
                  style={{ borderColor: hsl(THEME_VARS['--sidebar-border']), color: hsl(THEME_VARS['--foreground']) }}
                >
                  <FiRefreshCw className={`w-3.5 h-3.5 ${schedulesLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {schedulesError && (
                  <span className="text-xs" style={{ color: hsl(THEME_VARS['--destructive']) }}>{schedulesError}</span>
                )}
              </div>

              {/* Schedule cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Inbox Scanner Schedule */}
                {(() => {
                  const inboxSchedule = schedules.find((s) => s.id === INBOX_SCHEDULE_ID)
                  return (
                    <div
                      className="rounded-lg p-5 border"
                      style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <FiMail className="w-5 h-5" style={{ color: hsl(THEME_VARS['--primary']) }} />
                          <h3 className="font-serif text-base font-semibold" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                            Inbox Scanner
                          </h3>
                        </div>
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                          style={{
                            backgroundColor: inboxSchedule?.is_active ? 'hsl(140 50% 92%)' : hsl(THEME_VARS['--muted']),
                            color: inboxSchedule?.is_active ? '#16a34a' : hsl(THEME_VARS['--muted-foreground']),
                          }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: inboxSchedule?.is_active ? '#22c55e' : hsl(THEME_VARS['--muted-foreground']) }} />
                          {inboxSchedule?.is_active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <div className="space-y-2 text-sm mb-4" style={{ color: hsl(THEME_VARS['--card-foreground']) }}>
                        <div className="flex justify-between">
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Schedule:</span>
                          <span className="font-medium">{inboxSchedule?.cron_expression ? cronToHuman(inboxSchedule.cron_expression) : 'Every 2 hours'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Cron:</span>
                          <code className="text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: hsl(THEME_VARS['--secondary']) }}>
                            {inboxSchedule?.cron_expression ?? '0 */2 * * *'}
                          </code>
                        </div>
                        <div className="flex justify-between">
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Timezone:</span>
                          <span>{inboxSchedule?.timezone ?? 'UTC'}</span>
                        </div>
                        {inboxSchedule?.next_run_time && (
                          <div className="flex justify-between">
                            <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Next run:</span>
                            <span>{formatFullDate(inboxSchedule.next_run_time)}</span>
                          </div>
                        )}
                        {inboxSchedule?.last_run_at && (
                          <div className="flex justify-between">
                            <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Last run:</span>
                            <span className="flex items-center gap-1">
                              {formatFullDate(inboxSchedule.last_run_at)}
                              {inboxSchedule.last_run_success !== null && (
                                inboxSchedule.last_run_success ? <FiCheck className="w-3 h-3" style={{ color: '#22c55e' }} /> : <FiX className="w-3 h-3" style={{ color: hsl(THEME_VARS['--destructive']) }} />
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {inboxSchedule && (
                          <button
                            onClick={() => handleToggleSchedule(inboxSchedule)}
                            disabled={schedulesLoading}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-60"
                            style={{
                              borderColor: inboxSchedule.is_active ? hsl(THEME_VARS['--destructive']) : '#22c55e',
                              color: inboxSchedule.is_active ? hsl(THEME_VARS['--destructive']) : '#22c55e',
                            }}
                          >
                            {inboxSchedule.is_active ? <><FiPause className="w-3 h-3" /> Pause</> : <><FiPlay className="w-3 h-3" /> Resume</>}
                          </button>
                        )}
                        <button
                          onClick={() => loadScheduleLogs(INBOX_SCHEDULE_ID)}
                          disabled={logsLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
                          style={{ borderColor: hsl(THEME_VARS['--sidebar-border']), color: hsl(THEME_VARS['--foreground']) }}
                        >
                          <FiList className="w-3 h-3" />
                          View Logs
                        </button>
                      </div>
                    </div>
                  )
                })()}

                {/* Status Monitor Schedule */}
                {(() => {
                  const statusSchedule = schedules.find((s) => s.id === STATUS_SCHEDULE_ID)
                  return (
                    <div
                      className="rounded-lg p-5 border"
                      style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <FiCheckCircle className="w-5 h-5" style={{ color: hsl(THEME_VARS['--accent']) }} />
                          <h3 className="font-serif text-base font-semibold" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                            Status Monitor
                          </h3>
                        </div>
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                          style={{
                            backgroundColor: statusSchedule?.is_active ? 'hsl(140 50% 92%)' : hsl(THEME_VARS['--muted']),
                            color: statusSchedule?.is_active ? '#16a34a' : hsl(THEME_VARS['--muted-foreground']),
                          }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: statusSchedule?.is_active ? '#22c55e' : hsl(THEME_VARS['--muted-foreground']) }} />
                          {statusSchedule?.is_active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <div className="space-y-2 text-sm mb-4" style={{ color: hsl(THEME_VARS['--card-foreground']) }}>
                        <div className="flex justify-between">
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Schedule:</span>
                          <span className="font-medium">{statusSchedule?.cron_expression ? cronToHuman(statusSchedule.cron_expression) : 'Every 30 minutes'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Cron:</span>
                          <code className="text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: hsl(THEME_VARS['--secondary']) }}>
                            {statusSchedule?.cron_expression ?? '*/30 * * * *'}
                          </code>
                        </div>
                        <div className="flex justify-between">
                          <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Timezone:</span>
                          <span>{statusSchedule?.timezone ?? 'UTC'}</span>
                        </div>
                        {statusSchedule?.next_run_time && (
                          <div className="flex justify-between">
                            <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Next run:</span>
                            <span>{formatFullDate(statusSchedule.next_run_time)}</span>
                          </div>
                        )}
                        {statusSchedule?.last_run_at && (
                          <div className="flex justify-between">
                            <span style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>Last run:</span>
                            <span className="flex items-center gap-1">
                              {formatFullDate(statusSchedule.last_run_at)}
                              {statusSchedule.last_run_success !== null && (
                                statusSchedule.last_run_success ? <FiCheck className="w-3 h-3" style={{ color: '#22c55e' }} /> : <FiX className="w-3 h-3" style={{ color: hsl(THEME_VARS['--destructive']) }} />
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {statusSchedule && (
                          <button
                            onClick={() => handleToggleSchedule(statusSchedule)}
                            disabled={schedulesLoading}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-60"
                            style={{
                              borderColor: statusSchedule.is_active ? hsl(THEME_VARS['--destructive']) : '#22c55e',
                              color: statusSchedule.is_active ? hsl(THEME_VARS['--destructive']) : '#22c55e',
                            }}
                          >
                            {statusSchedule.is_active ? <><FiPause className="w-3 h-3" /> Pause</> : <><FiPlay className="w-3 h-3" /> Resume</>}
                          </button>
                        )}
                        <button
                          onClick={() => loadScheduleLogs(STATUS_SCHEDULE_ID)}
                          disabled={logsLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
                          style={{ borderColor: hsl(THEME_VARS['--sidebar-border']), color: hsl(THEME_VARS['--foreground']) }}
                        >
                          <FiList className="w-3 h-3" />
                          View Logs
                        </button>
                      </div>
                    </div>
                  )
                })()}
              </div>

              {/* Execution logs */}
              {selectedScheduleId && (
                <div className="mt-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-serif text-sm font-semibold uppercase tracking-wider" style={{ color: hsl(THEME_VARS['--foreground']) }}>
                      Execution Logs ({selectedScheduleId === INBOX_SCHEDULE_ID ? 'Inbox Scanner' : 'Status Monitor'})
                    </h3>
                    <button
                      onClick={() => { setSelectedScheduleId(null); setScheduleLogs([]) }}
                      className="text-xs p-1 rounded transition-colors hover:opacity-70"
                      style={{ color: hsl(THEME_VARS['--muted-foreground']) }}
                    >
                      <FiX className="w-4 h-4" />
                    </button>
                  </div>

                  {logsLoading ? (
                    <div className="flex items-center gap-2 py-6 justify-center" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                      <FiRefreshCw className="w-4 h-4 animate-spin" />
                      <span className="text-sm">Loading logs...</span>
                    </div>
                  ) : scheduleLogs.length === 0 ? (
                    <p className="text-sm py-6 text-center" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                      No execution logs found for this schedule.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {scheduleLogs.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-center gap-3 rounded-lg p-3 text-sm border"
                          style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}
                        >
                          {log.success ? (
                            <FiCheckCircle className="w-4 h-4 flex-shrink-0" style={{ color: '#22c55e' }} />
                          ) : (
                            <FiX className="w-4 h-4 flex-shrink-0" style={{ color: hsl(THEME_VARS['--destructive']) }} />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium" style={{ color: hsl(THEME_VARS['--foreground']) }}>
                                {formatFullDate(log.executed_at)}
                              </span>
                              <span className="text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: hsl(THEME_VARS['--secondary']), color: hsl(THEME_VARS['--muted-foreground']) }}>
                                Attempt {log.attempt}/{log.max_attempts}
                              </span>
                              <span className="text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                                Status: {log.response_status}
                              </span>
                            </div>
                            {log.error_message && (
                              <p className="text-xs mt-1" style={{ color: hsl(THEME_VARS['--destructive']) }}>
                                {truncate(log.error_message, 120)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Show other schedules from API if any */}
              {schedules.length > 0 && schedules.some((s) => s.id !== INBOX_SCHEDULE_ID && s.id !== STATUS_SCHEDULE_ID) && (
                <div className="mt-6">
                  <h3 className="font-serif text-sm font-semibold uppercase tracking-wider mb-3" style={{ color: hsl(THEME_VARS['--foreground']) }}>
                    Other Schedules
                  </h3>
                  <div className="space-y-2">
                    {schedules
                      .filter((s) => s.id !== INBOX_SCHEDULE_ID && s.id !== STATUS_SCHEDULE_ID)
                      .map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between rounded-lg p-3 border text-sm"
                          style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']) }}
                        >
                          <div className="min-w-0">
                            <span className="font-medium truncate" style={{ color: hsl(THEME_VARS['--foreground']) }}>{s.agent_id}</span>
                            <span className="ml-2 text-xs" style={{ color: hsl(THEME_VARS['--muted-foreground']) }}>
                              {s.cron_expression ? cronToHuman(s.cron_expression) : 'No schedule'}
                            </span>
                          </div>
                          <span
                            className="text-xs px-2 py-0.5 rounded-full flex-shrink-0"
                            style={{
                              backgroundColor: s.is_active ? 'hsl(140 50% 92%)' : hsl(THEME_VARS['--muted']),
                              color: s.is_active ? '#16a34a' : hsl(THEME_VARS['--muted-foreground']),
                            }}
                          >
                            {s.is_active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========== SETTINGS ========== */}
          {activeView === 'settings' && (
            <div className="max-w-2xl space-y-6">
              {/* Gmail filters */}
              <div
                className="rounded-lg p-5 border"
                style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <FiMail className="w-5 h-5" style={{ color: hsl(THEME_VARS['--primary']) }} />
                  <h3 className="font-serif text-base font-semibold" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                    Gmail Search Filters
                  </h3>
                </div>
                <p className="text-xs mb-3" style={{ color: hsl(THEME_VARS['--muted-foreground']), lineHeight: '1.65' }}>
                  Specify Gmail labels or senders to include or exclude. These are passed as context when scanning.
                </p>
                <textarea
                  value={settings.gmailFilters}
                  onChange={(e) => setSettings((prev) => ({ ...prev, gmailFilters: e.target.value }))}
                  placeholder="e.g., label:inbox -label:promotions, from:team@company.com, is:unread"
                  rows={3}
                  className="w-full text-sm rounded-lg px-3 py-2 border outline-none resize-none"
                  style={{
                    backgroundColor: hsl(THEME_VARS['--background']),
                    borderColor: hsl(THEME_VARS['--input']),
                    color: hsl(THEME_VARS['--foreground']),
                  }}
                />
              </div>

              {/* Slack channels */}
              <div
                className="rounded-lg p-5 border"
                style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <FiHash className="w-5 h-5" style={{ color: hsl(THEME_VARS['--accent']) }} />
                  <h3 className="font-serif text-base font-semibold" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                    Slack Channel Monitoring
                  </h3>
                </div>
                <p className="text-xs mb-3" style={{ color: hsl(THEME_VARS['--muted-foreground']), lineHeight: '1.65' }}>
                  List Slack channels to monitor, separated by commas. These are passed as context when scanning.
                </p>
                <textarea
                  value={settings.slackChannels}
                  onChange={(e) => setSettings((prev) => ({ ...prev, slackChannels: e.target.value }))}
                  placeholder="e.g., #general, #engineering, #product-design, #alerts"
                  rows={2}
                  className="w-full text-sm rounded-lg px-3 py-2 border outline-none resize-none"
                  style={{
                    backgroundColor: hsl(THEME_VARS['--background']),
                    borderColor: hsl(THEME_VARS['--input']),
                    color: hsl(THEME_VARS['--foreground']),
                  }}
                />
              </div>

              {/* Default priority */}
              <div
                className="rounded-lg p-5 border"
                style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <FiFlag className="w-5 h-5" style={{ color: hsl(THEME_VARS['--destructive']) }} />
                  <h3 className="font-serif text-base font-semibold" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                    Default Priority
                  </h3>
                </div>
                <p className="text-xs mb-3" style={{ color: hsl(THEME_VARS['--muted-foreground']), lineHeight: '1.65' }}>
                  Default priority assigned when the agent cannot determine priority automatically.
                </p>
                <select
                  value={settings.defaultPriority}
                  onChange={(e) => setSettings((prev) => ({ ...prev, defaultPriority: e.target.value }))}
                  className="text-sm rounded-lg px-3 py-2 border outline-none"
                  style={{
                    backgroundColor: hsl(THEME_VARS['--background']),
                    borderColor: hsl(THEME_VARS['--input']),
                    color: hsl(THEME_VARS['--foreground']),
                    borderRadius: '0.5rem',
                  }}
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              {/* Priority rules display */}
              <div
                className="rounded-lg p-5 border"
                style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
              >
                <h3 className="font-serif text-base font-semibold mb-3" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                  Priority Classification Guide
                </h3>
                <div className="space-y-3 text-sm" style={{ color: hsl(THEME_VARS['--card-foreground']), lineHeight: '1.65' }}>
                  <div className="flex items-start gap-3">
                    <span className="w-3 h-3 rounded-full flex-shrink-0 mt-1.5" style={{ backgroundColor: hsl(THEME_VARS['--destructive']) }} />
                    <div>
                      <span className="font-semibold">High</span> - Deadlines within 24 hours, client-facing requests, critical alerts, escalations from managers
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="w-3 h-3 rounded-full flex-shrink-0 mt-1.5" style={{ backgroundColor: hsl(THEME_VARS['--accent']) }} />
                    <div>
                      <span className="font-semibold">Medium</span> - Deadlines within a week, team requests, follow-ups on active projects
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="w-3 h-3 rounded-full flex-shrink-0 mt-1.5" style={{ backgroundColor: hsl(THEME_VARS['--muted']) }} />
                    <div>
                      <span className="font-semibold">Low</span> - FYI messages, newsletters, non-urgent documentation, informational updates
                    </div>
                  </div>
                </div>
              </div>

              {/* Action types guide */}
              <div
                className="rounded-lg p-5 border"
                style={{ backgroundColor: hsl(THEME_VARS['--card']), borderColor: hsl(THEME_VARS['--sidebar-border']), boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
              >
                <h3 className="font-serif text-base font-semibold mb-3" style={{ color: hsl(THEME_VARS['--foreground']), letterSpacing: '0.01em' }}>
                  Action Types
                </h3>
                <div className="space-y-3 text-sm" style={{ color: hsl(THEME_VARS['--card-foreground']), lineHeight: '1.65' }}>
                  <div className="flex items-start gap-3">
                    <FiStar className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: hsl(THEME_VARS['--primary']) }} />
                    <div>
                      <span className="font-semibold">Work On</span> - Tasks that require you to produce or create something (reviews, reports, code, documents)
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <FiClock className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: hsl(THEME_VARS['--accent']) }} />
                    <div>
                      <span className="font-semibold">Follow Up</span> - Items where you are waiting on someone else and need to check back
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <FiMessageSquare className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: hsl(THEME_VARS['--destructive']) }} />
                    <div>
                      <span className="font-semibold">Respond To</span> - Messages that need a direct reply or acknowledgment from you
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
