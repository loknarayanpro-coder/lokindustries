import { Router } from 'express';
import { prisma } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureActiveConfig, resolveProviderRuntime } from '../services/settingsService.js';
import { ensureOutreachSettings } from '../services/outreach/outreachSettingsService.js';
import { getTodaySentCounts } from '../services/outreach/senderService.js';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [
      countsRows,
      config,
      outreachSettings,
      sentToday,
      recentConversations,
      upcomingReminders,
      recentTasks,
      recentMemories,
    ] = await Promise.all([
      prisma.$queryRaw`
        SELECT
          (SELECT COUNT(*)::int FROM "Conversation" WHERE "userId" = ${userId} AND "archived" = false) AS "conversations",
          (SELECT COUNT(*)::int FROM "Message" m JOIN "Conversation" c ON m."conversationId" = c."id" WHERE c."userId" = ${userId}) AS "messages",
          (SELECT COUNT(*)::int FROM "Memory" WHERE "userId" = ${userId} AND "active" = true) AS "memories",
          (SELECT COUNT(*)::int FROM "Task" WHERE "userId" = ${userId} AND "status" <> 'completed') AS "openTasks",
          (SELECT COUNT(*)::int FROM "Reminder" WHERE "userId" = ${userId} AND "status" = 'scheduled') AS "upcomingReminders",
          (SELECT COUNT(*)::int FROM "Note" WHERE "userId" = ${userId}) AS "notes",
          (SELECT COUNT(*)::int FROM "UploadedDocument" WHERE "userId" = ${userId}) AS "documents",
          (SELECT COUNT(*)::int FROM "Project" WHERE "userId" = ${userId}) AS "projects",
          (SELECT COUNT(*)::int FROM "ToolExecution" WHERE "userId" = ${userId}) AS "toolExecutions",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId}) AS "leads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "hasWebsite" = false AND "optedOut" = false) AS "noWebsiteLeads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'drafted') AS "draftedLeads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'approved') AS "approvedLeads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'contacted') AS "contactedLeads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'replied') AS "repliedLeads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'won') AS "wonLeads",
          (SELECT COUNT(*)::int FROM "OutreachMessage" WHERE "userId" = ${userId} AND "status" = 'approved') AS "approvedOutreach"
      `,
      ensureActiveConfig(userId),
      ensureOutreachSettings(userId),
      getTodaySentCounts(userId),
      prisma.conversation.findMany({
        where: { userId, archived: false },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        include: {
          _count: { select: { messages: true } },
        },
      }),
      prisma.reminder.findMany({
        where: { userId, status: 'scheduled' },
        orderBy: { remindAt: 'asc' },
        take: 4,
      }),
      prisma.task.findMany({
        where: { userId, status: { not: 'completed' } },
        orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
        take: 5,
      }),
      prisma.memory.findMany({
        where: { userId, active: true },
        orderBy: { updatedAt: 'desc' },
        take: 4,
        select: { id: true, category: true, content: true, updatedAt: true },
      }),
    ]);

    const c = countsRows[0] || {};
    const runtime = resolveProviderRuntime(config);

    res.json({
      assistantName: req.user.assistantName,
      ownerName: req.user.ownerName,
      activePersonality: req.user.activePersonality,
      automationEnabled: req.user.automationEnabled,
      memoryEnabled: req.user.memoryEnabled,
      status: {
        backend: 'online',
        database: 'connected',
        aiConfigured: runtime.configured,
        aiProvider: runtime.preset,
        aiModel: runtime.model,
        aiIsLocal: runtime.isLocal,
        automationService: 'offline (Phase 6)',
      },
      counts: {
        conversations: Number(c.conversations || 0),
        messages: Number(c.messages || 0),
        memories: Number(c.memories || 0),
        openTasks: Number(c.openTasks || 0),
        upcomingReminders: Number(c.upcomingReminders || 0),
        notes: Number(c.notes || 0),
        documents: Number(c.documents || 0),
        projects: Number(c.projects || 0),
        toolExecutions: Number(c.toolExecutions || 0),
        leads: Number(c.leads || 0),
        noWebsiteLeads: Number(c.noWebsiteLeads || 0),
        approvedOutreach: Number(c.approvedOutreach || 0),
        sentToday: sentToday.emailSentToday + sentToday.whatsappSentToday,
        emailSentToday: sentToday.emailSentToday,
        whatsappSentToday: sentToday.whatsappSentToday,
        dailyEmailCap: outreachSettings.dailyEmailCap,
        dailyWhatsappCap: outreachSettings.dailyWhatsappCap,
        dailyCapTotal: outreachSettings.dailyEmailCap + outreachSettings.dailyWhatsappCap,
      },
      leadsPipeline: [
        { key: 'total', label: 'Leads', count: Number(c.leads || 0) },
        { key: 'no_site', label: 'No site', count: Number(c.noWebsiteLeads || 0) },
        { key: 'drafted', label: 'Drafted', count: Number(c.draftedLeads || 0) },
        { key: 'approved', label: 'Approved', count: Number(c.approvedLeads || 0) },
        { key: 'contacted', label: 'Contacted', count: Number(c.contactedLeads || 0) },
        { key: 'replied', label: 'Replied', count: Number(c.repliedLeads || 0) },
        { key: 'won', label: 'Won', count: Number(c.wonLeads || 0) },
      ],
      outreachEnabled: outreachSettings.outreachEnabled,
      recentConversations: recentConversations.map((c) => ({
        id: c.id,
        title: c.title,
        personalityMode: c.personalityMode,
        messageCount: c._count.messages,
        updatedAt: c.updatedAt,
      })),
      upcomingReminders,
      recentTasks,
      recentMemories,
      phaseStatus: {
        currentPhase: 1,
        completed: ['auth', 'chat', 'streaming', 'conversations', 'settings'],
        upcoming: ['memory', 'voice', 'search', 'documents', 'productivity', 'automation'],
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
