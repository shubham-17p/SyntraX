// MultiProviderAgent.js
// SyntraX — The Third Eye
// Created by Shubham Patel
// Currently: Google Gemini only

const { GoogleGenAI } = require('@google/genai');

class MultiProviderAgent {

    constructor(apiKey) {
        this.apiKey = apiKey;
        this.ai     = new GoogleGenAI({ apiKey });
    }

    // ── SIMPLE CHAT (no tools) ───────────────

    async chat(messages, systemInstruction) {
        const result = await this._retry({
            model: 'gemini-2.5-flash',
            contents: messages,
            config: { systemInstruction }
        });
        return result.text;
    }

    // ── AGENTIC RUN (with tools) ─────────────

    async run(messages, systemInstruction, tools, onToolCall) {
        const toolDeclarations = tools.map(t => ({
            name:        t.name,
            description: t.description,
            parameters:  t.parameters
        }));

        const History = [...messages];

        while (true) {
            const result = await this._retry({
                model: 'gemini-2.5-flash',
                contents: History,
                config: {
                    systemInstruction,
                    tools: [{ functionDeclarations: toolDeclarations }]
                }
            });

            if (result.functionCalls?.length > 0) {

                // Push all function calls together
                History.push({
                    role: 'model',
                    parts: result.functionCalls.map(fc => ({ functionCall: fc }))
                });

                for (const fc of result.functionCalls) {
                    const tool = tools.find(t => t.name === fc.name);
                    if (!tool) continue;

                    // UI callback
                    if (onToolCall) onToolCall(fc.name, fc.args);

                    // Execute tool
                    const response = tool.execute(fc.args);

                    History.push({
                        role: 'user',
                        parts: [{
                            functionResponse: {
                                name: fc.name,
                                response: { result: response }
                            }
                        }]
                    });
                }

            } else {
                return result.text;
            }
        }
    }

    // ── RETRY LOGIC ──────────────────────────

    async _retry(payload, retries = 3, delay = 2000) {
        for (let i = 0; i < retries; i++) {
            try {
                return await this.ai.models.generateContent(payload);
            } catch (err) {
                if (err.status === 503 && i < retries - 1) {
                    await this._sleep(delay);
                    delay *= 2;
                } else {
                    throw err;
                }
            }
        }
    }

    _sleep(ms) {
        return new Promise(r => setTimeout(r, ms));
    }
}

module.exports = MultiProviderAgent;