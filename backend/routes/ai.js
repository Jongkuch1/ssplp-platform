const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const aiService = require('../services/aiService');

router.post('/chat', authenticateToken, async (req, res) => {
  try {
    const { message, conversationHistory } = req.body;
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({ error: 'The AI assistant is not set up on this server' });
    }
    // Only the last few user and assistant turns are passed on.
    const history = (Array.isArray(conversationHistory) ? conversationHistory : [])
      .filter(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string')
      .slice(-10)
      .map(m => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const aiResponse = await aiService.getChatResponse(message.slice(0, 2000), history);
    res.json(aiResponse);
  } catch (error) {
    console.error('AI chat error:', error);
    res.status(500).json({ error: 'Failed to get AI response' });
  }
});

module.exports = router;
