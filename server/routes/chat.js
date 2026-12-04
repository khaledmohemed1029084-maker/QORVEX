/**
 * QORVEX AI — conversation engine routes.
 *
 * The chat endpoint only reports a model answer when a real provider answered.
 * Otherwise it returns an explicit not-configured status; no text is invented.
 */
import express from 'express';
import { complete, availableModels, llmStatus, QORVEX_SYSTEM_PROMPT } from '../services/llm.js';
import { badRequest, notFound, requireFields } from '../lib/http.js';

export function chatRoutes({ store, auth }) {
  const router = express.Router();

  router.get('/conversations', auth.requireUser, (req, res) => {
    const includeArchived = req.query.archived === 'true';
    const conversations = store
      .where('conversations', (row) => row.userId === req.user.id && (includeArchived ? true : !row.archived))
      .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
      .map((conversation) => {
        const messages = store.where('messages', (row) => row.conversationId === conversation.id);
        return {
          ...conversation,
          messageCount: messages.length,
          lastMessage: messages.length ? messages[messages.length - 1].content.slice(0, 160) : null,
        };
      });
    return res.json({ conversations, models: availableModels(), llm: llmStatus() });
  });

  router.post('/conversations', auth.requireUser, (req, res) => {
    const conversation = store.insert('conversations', {
      userId: req.user.id,
      title: String(req.body?.title || 'New conversation').slice(0, 120),
      model: req.body?.model || null,
      archived: false,
    });
    return res.status(201).json({ conversation });
  });

  router.get('/conversations/:id', auth.requireUser, (req, res) => {
    const conversation = store.get('conversations', req.params.id);
    if (!conversation || conversation.userId !== req.user.id) return notFound(res, 'Conversation not found.');
    const messages = store
      .where('messages', (row) => row.conversationId === conversation.id)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    return res.json({ conversation, messages, models: availableModels(), llm: llmStatus() });
  });

  router.patch('/conversations/:id', auth.requireUser, (req, res) => {
    const conversation = store.get('conversations', req.params.id);
    if (!conversation || conversation.userId !== req.user.id) return notFound(res, 'Conversation not found.');
    const patch = {};
    if (typeof req.body?.title === 'string') patch.title = req.body.title.trim().slice(0, 120) || 'Untitled';
    if (typeof req.body?.archived === 'boolean') patch.archived = req.body.archived;
    if (typeof req.body?.model === 'string') patch.model = req.body.model.slice(0, 80);
    return res.json({ conversation: store.update('conversations', conversation.id, patch) });
  });

  router.delete('/conversations/:id', auth.requireUser, (req, res) => {
    const conversation = store.get('conversations', req.params.id);
    if (!conversation || conversation.userId !== req.user.id) return notFound(res, 'Conversation not found.');
    store.removeWhere('messages', (row) => row.conversationId === conversation.id);
    store.remove('conversations', conversation.id);
    auth.audit(req, 'conversation.delete', { conversationId: conversation.id });
    return res.json({ ok: true });
  });

  router.get('/models', auth.requireUser, (_req, res) => {
    const status = llmStatus();
    return res.json({ models: availableModels(), status });
  });

  router.post('/chat', auth.requireUser, async (req, res) => {
    const missing = requireFields(req.body, ['message']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const content = String(req.body.message).trim();
    if (!content) return badRequest(res, 'Message cannot be empty.');
    if (content.length > 12000) return badRequest(res, 'Message is too long (maximum 12,000 characters).');

    let conversation = req.body.conversationId ? store.get('conversations', req.body.conversationId) : null;
    if (conversation && conversation.userId !== req.user.id) return notFound(res, 'Conversation not found.');
    if (!conversation) {
      conversation = store.insert('conversations', {
        userId: req.user.id,
        title: content.slice(0, 60) || 'New conversation',
        model: req.body.model || null,
        archived: false,
      });
    }

    const userMessage = store.insert('messages', {
      conversationId: conversation.id,
      userId: req.user.id,
      role: 'user',
      content,
      status: 'stored',
    });

    const history = store
      .where('messages', (row) => row.conversationId === conversation.id && row.role !== 'system' && row.status === 'stored')
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .slice(-20)
      .map((row) => ({ role: row.role, content: row.content }));

    try {
      const result = await complete({
        messages: history,
        system: QORVEX_SYSTEM_PROMPT,
        model: req.body.model || conversation.model || undefined,
        maxTokens: Number(req.body.maxTokens) > 0 ? Math.min(4000, Number(req.body.maxTokens)) : 1200,
        temperature: Number.isFinite(Number(req.body.temperature)) ? Math.max(0, Math.min(1.5, Number(req.body.temperature))) : 0.6,
      });
      const assistantMessage = store.insert('messages', {
        conversationId: conversation.id,
        userId: req.user.id,
        role: 'assistant',
        content: result.content,
        status: 'stored',
        provider: result.provider,
        model: result.model,
        usage: result.usage,
      });
      store.update('conversations', conversation.id, { model: result.model, updatedAt: new Date().toISOString() });
      store.insert('usageEvents', {
        userId: req.user.id,
        type: 'chat.completion',
        meta: { provider: result.provider, model: result.model, ...result.usage },
      });
      auth.audit(req, 'chat.completion', { conversationId: conversation.id, model: result.model });
      return res.json({
        conversation: store.get('conversations', conversation.id),
        userMessage,
        message: assistantMessage,
        llm: llmStatus(),
      });
    } catch (error) {
      if (error.code === 'PROVIDER_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'provider_not_configured',
          message: error.message,
          capability: error.capability,
          conversation: store.get('conversations', conversation.id),
          userMessage,
          storedAnswer: false,
        });
      }
      store.update('messages', userMessage.id, { status: 'failed', error: error.message });
      return res.status(502).json({
        error: 'provider_error',
        message: error.message,
        conversation: store.get('conversations', conversation.id),
        userMessage,
        storedAnswer: false,
      });
    }
  });

  return router;
}
