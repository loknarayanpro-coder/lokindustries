import { Router } from 'express';
import { prisma, checkDatabaseHealth } from '../config/db.js';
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
      dbHealth,
      config,
      conversationCount,
      messageCount,
      memoryCount,
      taskCount,
      reminderCount,
      noteCount,
      documentCount,
      projectCount,
      toolExecutionCount,
      leadCount,
      noWebsiteLeadCount,
      draftedLeadCount,
      approvedLeadCount,
      contactedLeadCount,
      repliedLeadCount,
      wonLeadCount,
      approvedQueueCount,
      outreachSettings,
      sentToday,
      recentConversations,
      upcomingReminders,
      recentTasks,
      recentMemories,
    ] = await Promise.all([
      checkDatabaseHealth(),
      ensureActiveConfig(userId),
      prisma.conversation.count({ where: { userId, archived: false } }),
      prisma.message.count({ where: { conversation: { userId } } }),
      prisma.memory.count({ where: { userId, active: true } }),
      prisma.task.count({ where: { userId, status: { not: 'completed' } } }),
      prisma.reminder.count({ where: { userId, status: 'scheduled' } }),
      prisma.note.count({ where: { userId } }),
      prisma.uploadedDocument.count({ where: { userId } }),
      prisma.project.count({ where: { userId } }),
      prisma.toolExecution.count({ where: { userId } }),
      prisma.lead.count({ where: { userId } }),
      prisma.lead.count({ where: { userId, hasWebsite: false, optedOut: false } }),
      prisma.lead.count({ where: { userId, status: 'drafted' } }),
      prisma.lead.count({ where: { userId, status: 'approved' } }),
      prisma.lead.count({ where: { userId, status: 'contacted' } }),
      prisma.lead.count({ where: { userId, status: 'replied' } }),
      prisma.lead.count({ where: { userId, status: 'won' } }),
      prisma.outreachMessage.count({ where: { userId, status: 'approved' } }),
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

    const runtime = resolveProviderRuntime(config);

    res.json({
      assistantName: req.user.assistantName,
      ownerName: req.user.ownerName,
      activePersonality: req.user.activePersonality,
      automationEnabled: req.user.automationEnabled,
      memoryEnabled: req.user.memoryEnabled,
      status: {
        backend: 'online',
        database: dbHealth.ok ? 'connected' : 'error',
        aiConfigured: runtime.configured,
        aiProvider: runtime.preset,
        aiModel: runtime.model,
        aiIsLocal: runtime.isLocal,
        automationService: 'offline (Phase 6)',
      },
      counts: {
        conversations: conversationCount,
        messages: messageCount,
        memories: memoryCount,
        openTasks: taskCount,
        upcomingReminders: reminderCount,
        notes: noteCount,
        documents: documentCount,
        projects: projectCount,
        toolExecutions: toolExecutionCount,
        leads: leadCount,
        noWebsiteLeads: noWebsiteLeadCount,
        approvedOutreach: approvedQueueCount,
        sentToday: sentToday.emailSentToday + sentToday.whatsappSentToday,
        emailSentToday: sentToday.emailSentToday,
        whatsappSentToday: sentToday.whatsappSentToday,
        dailyEmailCap: outreachSettings.dailyEmailCap,
        dailyWhatsappCap: outreachSettings.dailyWhatsappCap,
        dailyCapTotal: outreachSettings.dailyEmailCap + outreachSettings.dailyWhatsappCap,
      },
      leadsPipeline: [
        { key: 'total', label: 'Leads', count: leadCount },
        { key: 'no_site', label: 'No site', count: noWebsiteLeadCount },
        { key: 'drafted', label: 'Drafted', count: draftedLeadCount },
        { key: 'approved', label: 'Approved', count: approvedLeadCount },
        { key: 'contacted', label: 'Contacted', count: contactedLeadCount },
        { key: 'replied', label: 'Replied', count: repliedLeadCount },
        { key: 'won', label: 'Won', count: wonLeadCount },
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
