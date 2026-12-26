import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, Copy, Mail, MessageCircle, Phone, Send, Trash2, X } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../lib/api';

const MSG_DOT = {
  draft: '#7c786c',
  approved: '#f5c518',
  sending: '#d99b38',
  sent: '#52c48a',
  failed: '#e5484d',
  cancelled: '#636369',
};

export function OutreachPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'settings' ? 'settings' : 'queue';

  const [messages, setMessages] = useState([]);
  const [today, setToday] = useState({
    emailSentToday: 0,
    whatsappSentToday: 0,
    dailyEmailCap: 25,
    dailyWhatsappCap: 20,
    outreachEnabled: false,
  });
  const [statusFilter, setStatusFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ subject: '', body: '' });
  const [busyId, setBusyId] = useState(null);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const [settingsForm, setSettingsForm] = useState({
    senderName: '',
    businessName: '',
    portfolioUrl: '',
    senderEmail: '',
    replyToEmail: '',
    defaultOffer: '',
    signature: '',
    unsubscribeText: '',
    googlePlacesApiKey: '',
    emailProvider: 'none',
    resendApiKey: '',
    smtpHost: '',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: '',
    smtpPass: '',
    whatsappPhoneNumberId: '',
    whatsappTemplateName: '',
    whatsappTemplateLang: 'en_US',
    whatsappToken: '',
    dailyEmailCap: 25,
    dailyWhatsappCap: 20,
    minDelaySeconds: 15,
    outreachEnabled: false,
    googlePlacesConfigured: false,
    googleKeyLastFour: null,
    emailConfigured: false,
    resendKeyLastFour: null,
    smtpPassLastFour: null,
    whatsappConfigured: false,
    whatsappTokenLastFour: null,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadQueue = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (channelFilter !== 'all') qs.set('channel', channelFilter);
      const res = await apiFetch(`/outreach/queue${qs.toString() ? `?${qs.toString()}` : ''}`);
      setMessages(res.messages || []);
      if (res.today) setToday(res.today);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, channelFilter]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await apiFetch('/outreach/settings');
      setSettingsForm((prev) => ({
        ...prev,
        ...res.settings,
        googlePlacesApiKey: '',
        resendApiKey: '',
        smtpPass: '',
        whatsappToken: '',
      }));
      if (res.today) {
        setToday((prev) => ({
          ...prev,
          ...res.today,
          dailyEmailCap: res.settings.dailyEmailCap,
          dailyWhatsappCap: res.settings.dailyWhatsappCap,
          outreachEnabled: res.settings.outreachEnabled,
        }));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }, []);

  useEffect(() => {
    loadQueue();
    loadSettings();
  }, [loadQueue, loadSettings]);

  const handleSaveEdit = async (msgId) => {
    setBusyId(msgId);
    try {
      await apiFetch(`/outreach/messages/${msgId}`, { method: 'PATCH', body: editDraft });
      setEditingId(null);
      setFeedback({ type: 'success', text: 'Draft updated' });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (msgId) => {
    setBusyId(msgId);
    try {
      await apiFetch(`/outreach/messages/${msgId}`, {
        method: 'PATCH',
        body: { status: 'approved' },
      });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllDrafts = async () => {
    const draftIds = messages
      .filter((m) => m.status === 'draft' && !m.lead.optedOut)
      .map((m) => m.id);
    if (!draftIds.length) return;
    try {
      const res = await apiFetch('/outreach/messages/batch-approve', {
        method: 'POST',
        body: { messageIds: draftIds },
      });
      setFeedback({ type: 'success', text: `Approved ${res.approvedCount} drafts` });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSendOne = async (msgId) => {
    setBusyId(msgId);
    setFeedback(null);
    try {
      await apiFetch(`/outreach/messages/${msgId}/send`, { method: 'POST' });
      setFeedback({ type: 'success', text: 'Message sent' });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      await loadQueue();
    } finally {
      setBusyId(null);
    }
  };

  const handleSendApprovedBatch = async () => {
    setSendingBatch(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/outreach/send-approved', {
        method: 'POST',
        body: { limit: 10, channel: channelFilter },
      });
      setFeedback({
        type: res.failedCount === 0 ? 'success' : 'error',
        text: `Batch finished: ${res.sentCount} sent, ${res.failedCount} failed`,
      });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSendingBatch(false);
    }
  };

  const handleDeleteMsg = async (msgId) => {
    try {
      await apiFetch(`/outreach/messages/${msgId}`, { method: 'DELETE' });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleOpenWhatsappAndMarkSent = async (msg) => {
    if (msg.whatsappUrl) {
      window.open(msg.whatsappUrl, '_blank', 'noopener,noreferrer');
    }
    if (msg.status === 'sent') return;
    setBusyId(msg.id);
    try {
      await apiFetch(`/outreach/messages/${msg.id}/mark-sent`, { method: 'POST' });
      setFeedback({ type: 'success', text: `Opened WhatsApp & marked ${msg.lead.businessName} as contacted` });
      await loadQueue();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSendingArmed = async () => {
    const next = !today.outreachEnabled;
    try {
      const res = await apiFetch('/outreach/settings', {
        method: 'PATCH',
        body: { outreachEnabled: next },
      });
      setToday((prev) => ({ ...prev, outreachEnabled: res.settings.outreachEnabled }));
      setSettingsForm((prev) => ({ ...prev, outreachEnabled: res.settings.outreachEnabled }));
      setFeedback({
        type: 'success',
        text: next ? 'Automated sending is now ARMED' : 'Sending is now PAUSED',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    try {
      const body = {
        senderName: settingsForm.senderName,
        businessName: settingsForm.businessName,
        portfolioUrl: settingsForm.portfolioUrl,
        senderEmail: settingsForm.senderEmail,
        replyToEmail: settingsForm.replyToEmail,
        defaultOffer: settingsForm.defaultOffer,
        signature: settingsForm.signature,
        unsubscribeText: settingsForm.unsubscribeText,
        emailProvider: settingsForm.emailProvider,
        smtpHost: settingsForm.smtpHost,
        smtpPort: Number(settingsForm.smtpPort),
        smtpSecure: Boolean(settingsForm.smtpSecure),
        smtpUser: settingsForm.smtpUser,
        whatsappPhoneNumberId: settingsForm.whatsappPhoneNumberId,
        whatsappTemplateName: settingsForm.whatsappTemplateName,
        whatsappTemplateLang: settingsForm.whatsappTemplateLang,
        dailyEmailCap: Number(settingsForm.dailyEmailCap),
        dailyWhatsappCap: Number(settingsForm.dailyWhatsappCap),
        minDelaySeconds: Number(settingsForm.minDelaySeconds),
        outreachEnabled: Boolean(settingsForm.outreachEnabled),
      };
      if (settingsForm.googlePlacesApiKey.trim())
        body.googlePlacesApiKey = settingsForm.googlePlacesApiKey.trim();
      if (settingsForm.resendApiKey.trim()) body.resendApiKey = settingsForm.resendApiKey.trim();
      if (settingsForm.smtpPass.trim()) body.smtpPass = settingsForm.smtpPass.trim();
      if (settingsForm.whatsappToken.trim()) body.whatsappToken = settingsForm.whatsappToken.trim();

      const res = await apiFetch('/outreach/settings', { method: 'PATCH', body });
      setSettingsForm((prev) => ({
        ...prev,
        ...res.settings,
        googlePlacesApiKey: '',
        resendApiKey: '',
        smtpPass: '',
        whatsappToken: '',
      }));
      setToday((prev) => ({
        ...prev,
        dailyEmailCap: res.settings.dailyEmailCap,
        dailyWhatsappCap: res.settings.dailyWhatsappCap,
        outreachEnabled: res.settings.outreachEnabled,
      }));
      setFeedback({ type: 'success', text: 'Outreach settings saved' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingSettings(false);
    }
  };

  const approvedCount = messages.filter((m) => m.status === 'approved').length;
  const draftCount = messages.filter((m) => m.status === 'draft').length;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#f5c518]/20 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-4xl font-bold uppercase leading-none tracking-[0.04em] text-[#f5f3ed]">
            Outreach Queue
          </h1>
          <p className="mt-1.5 text-sm text-[#a6a295]">
            Review drafted pitches, approve batches, and send within daily limits
          </p>
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] p-0.5">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`rounded-md px-3 py-1.5 text-xs transition-colors duration-150 ${
              activeTab === 'queue'
                ? 'bg-[#17150f] font-medium text-[#f5f3ed]'
                : 'text-[#a6a295] hover:text-[#f5f3ed]'
            }`}
          >
            Queue
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'settings' })}
            className={`rounded-md px-3 py-1.5 text-xs transition-colors duration-150 ${
              activeTab === 'settings'
                ? 'bg-[#17150f] font-medium text-[#f5f3ed]'
                : 'text-[#a6a295] hover:text-[#f5f3ed]'
            }`}
          >
            Setup
          </button>
        </div>
      </div>

      {/* Caps & kill-switch bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={handleToggleSendingArmed}
            title="Click to toggle automated sending on or off"
            className={`inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
              today.outreachEnabled
                ? 'border-[#52c48a]/40 bg-[#52c48a]/12 text-[#9ae0be]'
                : 'border-[#f5c518]/35 bg-[#f5c518]/10 text-[#f5c518]'
            }`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: today.outreachEnabled ? '#52c48a' : '#f5c518' }}
            />
            {today.outreachEnabled ? 'Sending Armed (Pause)' : 'Sending Paused (Enable)'}
          </button>
          <span className="tabular font-mono text-[#a6a295]">
            Email <span className="text-[#f5f3ed]">{today.emailSentToday}</span> / {today.dailyEmailCap}
          </span>
          <span className="tabular font-mono text-[#a6a295]">
            WhatsApp <span className="text-[#f5f3ed]">{today.whatsappSentToday}</span> /{' '}
            {today.dailyWhatsappCap}
          </span>
        </div>

        {activeTab === 'queue' && (
          <div className="flex flex-wrap items-center gap-2">
            {draftCount > 0 && (
              <button
                type="button"
                onClick={handleApproveAllDrafts}
                className="h-8 rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-3 text-xs text-[#f5f3ed] hover:bg-[#1f1c12]"
              >
                Approve drafts ({draftCount})
              </button>
            )}
            <button
              type="button"
              disabled={sendingBatch || approvedCount === 0}
              onClick={handleSendApprovedBatch}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg gold-btn hud-chamfer-sm px-3.5 text-xs hover:bg-[#ffcf29] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
              {sendingBatch ? 'Sending' : `Send approved (${approvedCount})`}
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-[#52c48a]/30 bg-[#52c48a]/10 text-[#9ae0be]'
              : 'border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {activeTab === 'queue' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {['all', 'draft', 'approved', 'sent', 'failed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`relative h-8 rounded-lg px-3 text-xs capitalize transition-colors duration-150 ${
                    statusFilter === st
                      ? 'font-medium text-[#050504]'
                      : 'text-[#7c786c] hover:bg-[#0c0b08] hover:text-[#f5f3ed]'
                  }`}
                >
                  {statusFilter === st && (
                    <motion.span
                      layoutId="outreach-status-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#f5c518]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{st}</span>
                </button>
              ))}
            </div>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="h-8 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] px-3 text-xs text-[#f5f3ed]"
            >
              <option value="all">All channels</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </div>

          {loading ? (
            <div className="h-32 rounded-xl bg-[#0c0b08]" />
          ) : messages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#f5c518]/22 bg-[#0c0b08] px-6 py-12 text-center">
              <p className="text-sm text-[#f5f3ed]">Queue is empty</p>
              <p className="mt-1 text-xs text-[#7c786c]">
                Select leads in Client Leads and click Draft to generate outreach messages
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => {
                const isEditing = editingId === msg.id;
                const isEmail = msg.channel === 'email';
                return (
                  <div
                    key={msg.id}
                    className="space-y-3 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-[#a6a295]">
                          {isEmail ? (
                            <Mail className="h-4 w-4" strokeWidth={1.5} />
                          ) : (
                            <MessageCircle className="h-4 w-4" strokeWidth={1.5} />
                          )}
                          {isEmail ? 'Email' : 'WhatsApp'}
                        </span>
                        <span className="text-sm font-medium text-[#f5f3ed]">
                          {msg.lead.businessName}
                        </span>
                        <span className="font-mono text-[#7c786c]">
                          {isEmail ? msg.lead.email || 'no email' : msg.lead.phone || 'no phone'}
                        </span>
                        <span className="inline-flex items-center gap-1.5 capitalize text-[#a6a295]">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: MSG_DOT[msg.status] || '#7c786c' }}
                          />
                          {msg.status}
                        </span>
                        {msg.sequenceStep === 2 && (
                          <span className="font-mono text-[#7c786c]">Step 2</span>
                        )}
                      </div>
                      <span className="tabular font-mono text-xs text-[#7c786c]">
                        {formatRelativeTime(msg.sentAt || msg.updatedAt)}
                      </span>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2.5">
                        {isEmail && (
                          <input
                            value={editDraft.subject}
                            onChange={(e) => setEditDraft((d) => ({ ...d, subject: e.target.value }))}
                            placeholder="Subject"
                            className="h-9 w-full rounded-lg border border-[#f5c518]/28 bg-[#030302] px-3 text-xs text-[#f5f3ed] focus:border-[#f5c518]"
                          />
                        )}
                        <textarea
                          rows={5}
                          value={editDraft.body}
                          onChange={(e) => setEditDraft((d) => ({ ...d, body: e.target.value }))}
                          className="w-full rounded-lg border border-[#f5c518]/28 bg-[#030302] p-3 text-sm leading-relaxed text-[#f5f3ed] focus:border-[#f5c518]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-8 rounded-lg px-3 text-xs text-[#a6a295] hover:bg-[#17150f]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => handleSaveEdit(msg.id)}
                            className="h-8 rounded-lg gold-btn hud-chamfer-sm px-3 text-xs hover:bg-[#ffcf29]"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[#f5f3ed]/6 bg-[#030302] p-4 text-sm leading-relaxed text-[#f5f3ed]">
                        {isEmail && msg.subject && (
                          <div className="mb-2 border-b border-[#f5c518]/20 pb-2 text-xs font-medium text-[#a6a295]">
                            {msg.subject}
                          </div>
                        )}
                        <div className="whitespace-pre-wrap">{msg.body}</div>
                      </div>
                    )}

                    {msg.error && (
                      <div className="rounded-lg border border-[#e5484d]/30 bg-[#e5484d]/10 px-3 py-2 text-xs text-[#f3a3a6]">
                        {msg.error}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              msg.id,
                              isEmail && msg.subject ? `Subject: ${msg.subject}\n\n${msg.body}` : msg.body,
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#a6a295] hover:bg-[#17150f] hover:text-[#f5f3ed]"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-[#52c48a]" strokeWidth={1.5} />
                          ) : (
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                          )}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>

                        {msg.status !== 'sent' && !isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(msg.id);
                              setEditDraft({ subject: msg.subject || '', body: msg.body });
                            }}
                            className="h-8 rounded-lg px-2.5 text-xs text-[#a6a295] hover:bg-[#17150f] hover:text-[#f5f3ed]"
                          >
                            Edit
                          </button>
                        )}

                        {msg.lead.telUrl && (
                          <a
                            href={msg.lead.telUrl}
                            title={`Call ${msg.lead.phone}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#f5c518]/28 bg-[#f5c518]/10 px-2.5 text-xs font-medium text-[#f5c518] hover:bg-[#f5c518]/20"
                          >
                            <Phone className="h-3.5 w-3.5" strokeWidth={1.6} />
                            Call
                          </a>
                        )}

                        {msg.whatsappUrl && msg.status !== 'sent' ? (
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => handleOpenWhatsappAndMarkSent(msg)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#52c48a]/40 bg-[#52c48a]/12 px-3 text-xs font-medium text-[#9ae0be] transition-colors hover:bg-[#52c48a]/20"
                          >
                            <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.6} />
                            Open WhatsApp &amp; Mark Sent
                          </button>
                        ) : msg.whatsappUrl ? (
                          <a
                            href={msg.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#a6a295] hover:bg-[#17150f] hover:text-[#f5f3ed]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Open again
                          </a>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        {msg.status === 'draft' && (
                          <button
                            type="button"
                            disabled={busyId === msg.id || msg.lead.optedOut}
                            onClick={() => handleApprove(msg.id)}
                            className="h-8 rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-3 text-xs font-medium text-[#f5f3ed] hover:bg-[#1f1c12] disabled:opacity-40"
                          >
                            Approve
                          </button>
                        )}
                        {msg.status === 'approved' && (
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => handleSendOne(msg.id)}
                            className="h-8 rounded-lg gold-btn hud-chamfer-sm px-3 text-xs hover:bg-[#ffcf29] disabled:opacity-50"
                          >
                            {busyId === msg.id ? 'Sending' : 'Send now'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteMsg(msg.id)}
                          title="Delete"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c786c] hover:bg-[#e5484d]/15 hover:text-[#e5484d]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <section className="space-y-4 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
            <h2 className="text-sm font-medium text-[#f5f3ed]">Sender profile</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Sender name</label>
                <input
                  placeholder="Alex"
                  value={settingsForm.senderName}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderName: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Business name</label>
                <input
                  placeholder="Studio name"
                  value={settingsForm.businessName}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, businessName: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Portfolio URL</label>
                <input
                  type="url"
                  placeholder="https://example.com"
                  value={settingsForm.portfolioUrl}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, portfolioUrl: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Sender email</label>
                <input
                  type="email"
                  placeholder="you@domain.com"
                  value={settingsForm.senderEmail}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderEmail: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#a6a295]">Default website offer</label>
              <textarea
                rows={2}
                value={settingsForm.defaultOffer}
                onChange={(e) => setSettingsForm((s) => ({ ...s, defaultOffer: e.target.value }))}
                className="w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] p-3 text-sm text-[#f5f3ed]"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Signature</label>
                <textarea
                  rows={2}
                  value={settingsForm.signature}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, signature: e.target.value }))}
                  className="w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] p-3 text-sm text-[#f5f3ed]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Opt-out line</label>
                <textarea
                  rows={2}
                  value={settingsForm.unsubscribeText}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, unsubscribeText: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] p-3 text-sm text-[#f5f3ed]"
                />
              </div>
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-[#f5f3ed]">Google Places API</h2>
              {settingsForm.googlePlacesConfigured && (
                <span className="font-mono text-xs text-[#52c48a]">
                  Saved ••••{settingsForm.googleKeyLastFour}
                </span>
              )}
            </div>
            <input
              type="password"
              placeholder={settingsForm.googlePlacesConfigured ? 'Replace saved key' : 'API key'}
              value={settingsForm.googlePlacesApiKey}
              onChange={(e) => setSettingsForm((s) => ({ ...s, googlePlacesApiKey: e.target.value }))}
              className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
            />
          </section>

          <section className="space-y-4 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-[#f5f3ed]">Email delivery</h2>
              <select
                value={settingsForm.emailProvider}
                onChange={(e) => setSettingsForm((s) => ({ ...s, emailProvider: e.target.value }))}
                className="h-8 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-xs text-[#f5f3ed]"
              >
                <option value="none">Disabled</option>
                <option value="resend">Resend API</option>
                <option value="smtp">Custom SMTP</option>
              </select>
            </div>

            {settingsForm.emailProvider === 'resend' && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-[#a6a295]">
                  <span>Resend API key</span>
                  {settingsForm.resendKeyLastFour && (
                    <span className="font-mono text-[#52c48a]">
                      ••••{settingsForm.resendKeyLastFour}
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  placeholder="API key"
                  value={settingsForm.resendApiKey}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, resendApiKey: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
                />
              </div>
            )}

            {settingsForm.emailProvider === 'smtp' && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <input
                  placeholder="SMTP host"
                  value={settingsForm.smtpHost}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, smtpHost: e.target.value }))}
                  className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
                />
                <input
                  type="number"
                  placeholder="Port"
                  value={settingsForm.smtpPort}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, smtpPort: e.target.value }))}
                  className="tabular h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
                />
                <input
                  placeholder="Username"
                  value={settingsForm.smtpUser}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, smtpUser: e.target.value }))}
                  className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
                />
                <input
                  type="password"
                  placeholder={
                    settingsForm.smtpPassLastFour ? 'Replace saved password' : 'App password'
                  }
                  value={settingsForm.smtpPass}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, smtpPass: e.target.value }))}
                  className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
                />
                <label className="inline-flex items-center gap-2 text-xs text-[#a6a295]">
                  <input
                    type="checkbox"
                    checked={settingsForm.smtpSecure}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, smtpSecure: e.target.checked }))}
                    className="h-4 w-4 accent-[#f5c518]"
                  />
                  Use TLS/SSL
                </label>
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-[#f5f3ed]">WhatsApp Business Cloud API</h2>
              {settingsForm.whatsappConfigured && (
                <span className="font-mono text-xs text-[#52c48a]">
                  ••••{settingsForm.whatsappTokenLastFour}
                </span>
              )}
            </div>
            <p className="text-xs text-[#a6a295]">
              Optional. Drafts always include an Open WhatsApp link for manual sending
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <input
                placeholder="Phone Number ID"
                value={settingsForm.whatsappPhoneNumberId}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, whatsappPhoneNumberId: e.target.value }))
                }
                className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
              />
              <input
                placeholder="Template name (optional)"
                value={settingsForm.whatsappTemplateName}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, whatsappTemplateName: e.target.value }))
                }
                className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed]"
              />
              <input
                type="password"
                placeholder="Access token"
                value={settingsForm.whatsappToken}
                onChange={(e) => setSettingsForm((s) => ({ ...s, whatsappToken: e.target.value }))}
                className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed] md:col-span-2"
              />
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
            <h2 className="text-sm font-medium text-[#f5f3ed]">Limits and kill-switch</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Daily email cap</label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={settingsForm.dailyEmailCap}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, dailyEmailCap: e.target.value }))}
                  className="tabular h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-sm text-[#f5f3ed]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Daily WhatsApp cap</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={settingsForm.dailyWhatsappCap}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, dailyWhatsappCap: e.target.value }))
                  }
                  className="tabular h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-sm text-[#f5f3ed]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#a6a295]">Delay (seconds)</label>
                <input
                  type="number"
                  min="0"
                  max="300"
                  value={settingsForm.minDelaySeconds}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, minDelaySeconds: e.target.value }))
                  }
                  className="tabular h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-sm text-[#f5f3ed]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#f5c518]/20 pt-4">
              <div>
                <div className="text-sm text-[#f5f3ed]">Enable automated sending</div>
                <div className="text-xs text-[#7c786c]">
                  Only approved drafts for non-opted-out leads are sent
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settingsForm.outreachEnabled}
                onClick={() =>
                  setSettingsForm((s) => ({ ...s, outreachEnabled: !s.outreachEnabled }))
                }
                className={`relative h-6 w-11 rounded-full transition-colors duration-150 ${
                  settingsForm.outreachEnabled ? 'bg-[#f5c518]' : 'bg-[#1f1c12]'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full transition-transform duration-150 ${
                    settingsForm.outreachEnabled ? 'translate-x-5 bg-[#030302]' : 'translate-x-0.5 bg-[#f5f3ed]'
                  }`}
                />
              </button>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="h-9 rounded-lg gold-btn hud-chamfer-sm px-5 text-xs transition-colors duration-150 hover:bg-[#ffcf29] disabled:opacity-60"
            >
              {savingSettings ? 'Saving' : 'Save settings'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
