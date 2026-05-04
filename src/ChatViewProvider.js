// src/ChatViewProvider.js — SyntraX AI Coding Assistance v3
// by Shubham Patel

const vscode       = require('vscode');
const path         = require('path');
const fs           = require('fs');
const { GoogleGenAI, Type } = require('@google/genai');
const { showDiff } = require('./diffUtil');

class ChatViewProvider {
    constructor(context) {
        this.context  = context;
        this._view    = null;
        this.messages = context.globalState.get('syntrax_messages', []);
        this.isStopped  = false;
        this.isRunning  = false;
    }

    resolveWebviewView(webviewView) {
        this._view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')]
        };
        webviewView.webview.html = this._getHTML(webviewView.webview);
        webviewView.webview.onDidReceiveMessage(msg => this._onMessage(msg));
    }

    async _onMessage(msg) {
        switch (msg.command) {

            case 'ready': {
                const k = await this.context.secrets.get('syntrax_key');
                this.postToWebview({ command: 'apiStatus', hasKey: !!k });
                if (k && this.messages.length > 0) {
                    setTimeout(() => {
                        this.postToWebview({ command: 'restore', messages: this.messages });
                    }, 100);
                }
                break;
            }

            case 'init': break;

            case 'setKey': {
                this.postToWebview({ command: 'keyValidating' });
                try {
                    const testAi = new GoogleGenAI({ apiKey: msg.key });
                    await testAi.models.generateContent({
                        model: 'gemini-2.5-flash',
                        contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
                        config: { maxOutputTokens: 1 }
                    });
                    await this.context.secrets.store('syntrax_key', msg.key);
                    this.messages = [];
                    this.context.globalState.update('syntrax_messages', []);
                    this.postToWebview({ command: 'keySet' });
                    vscode.window.showInformationMessage('SyntraX: API Key saved!');
                } catch(e) {
                    const is401 = e.status === 401 || e.message?.includes('API_KEY_INVALID') || e.message?.includes('invalid');
                    this.postToWebview({ command: 'keyError', message: is401
                        ? 'Invalid API key. Please check and try again.'
                        : 'Could not connect. Check your internet or try again.' });
                }
                break;
            }

            case 'send':
                await this._process(msg.text);
                break;

            case 'stop':
                this.isStopped = true;
                this.isRunning = false;
                this._sys('Stopped.');
                this.postToWebview({ command: 'running', val: false });
                break;

            case 'clear':
                this.messages = [];
                this.context.globalState.update('syntrax_messages', []);
                this.postToWebview({ command: 'cleared' });
                break;
        }
    }

    async _process(text) {
        const t = text.trim();
        if (!t) return;
        this._addMsg('user', t);

        const key = await this.context.secrets.get('syntrax_key');
        if (!key) { this.postToWebview({ command: 'showSetup' }); return; }

        if (/^(create|generate|make|build)\b/i.test(t)) {
            const target = this._resolveFromText(t);
            await this._doCreate(t, target.full, key);
            return;
        }
        if (/^(scan|check)\b/i.test(t)) {
            const target = this._resolveFromText(t);
            if (!fs.existsSync(target.full)) { this._err(`Not found: ${target.display}`); return; }
            await this._doScan(target.full, key);
            return;
        }
        if (/^(fix|repair|debug)\b/i.test(t)) {
            const target = this._resolveFromText(t);
            if (!fs.existsSync(target.full)) { this._err(`Not found: ${target.display}`); return; }
            await this._doFix(target.full, key);
            return;
        }
        if (/^(delete|remove|del)\b/i.test(t)) {
            const target = this._resolveFromText(t);
            if (!fs.existsSync(target.full)) { this._err(`Not found: ${target.display}`); return; }
            const isDir = fs.statSync(target.full).isDirectory();
            await this._doDelete(target.full, target.display, isDir);
            return;
        }
        await this._doChat(t, key);
    }

    _resolveFromText(text) {
        const ws = vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath || '';
        const insideParts = [];
        const insideRegex = /(\w[\w.\-]*)\s+(?:folder|file|directory)/gi;
        let m;
        while ((m = insideRegex.exec(text)) !== null) insideParts.push(m[1]);
        const insideMatches = [...text.matchAll(/(?:inside|in|into)\s+([\w.\-]+)/gi)];
        for (const im of insideMatches) {
            if (!insideParts.includes(im[1])) insideParts.push(im[1]);
        }
        const fileMatch = text.match(/([\w.\-]+\.(?:html|css|js|ts|jsx|tsx|py|java|json|cpp|c))/i);
        const unique = [...new Set(insideParts)];
        let relative = '';
        if (unique.length > 0) {
            relative = unique.reverse().join(path.sep);
            if (fileMatch && !relative.includes(fileMatch[1])) relative = relative + path.sep + fileMatch[1];
        } else if (fileMatch) {
            relative = fileMatch[1];
        }
        const full    = ws ? path.join(ws, relative) : relative;
        const display = relative || '(workspace root)';
        return { relative, full, display };
    }

    async _doCreate(prompt, targetDir, key) {
        this._startRun();
        const ai = new GoogleGenAI({ apiKey: key });
        this._sys(`Creating inside ${path.basename(targetDir)}...`);
        const history = [{
            role: 'user',
            parts: [{ text: `${prompt}\n\nCreate ALL files inside this exact directory: ${targetDir}\nDo NOT create files anywhere else.` }]
        }];
        try {
            await this._loop(ai, history, this._instrCreate(), [this._toolMkdir(), this._toolWriteCreate()]);
        } catch(e) {
            if (!this.isStopped) this._err(`Error: ${e.message}`);
        }
        this._endRun();
    }

    async _doScan(targetPath, key) {
        this._startRun();
        const ai     = new GoogleGenAI({ apiKey: key });
        const isFile = fs.existsSync(targetPath) && fs.statSync(targetPath).isFile();
        this._sys(`Scanning ${path.basename(targetPath)}...`);
        const history = [{
            role: 'user',
            parts: [{ text: `${isFile ? 'Scan this file' : 'Scan ALL files in this folder'} for issues. DO NOT fix anything.\nPath: ${targetPath}` }]
        }];
        try {
            await this._loop(ai, history, this._instrScan(), [this._toolList(), this._toolRead()]);
        } catch(e) {
            if (!this.isStopped) this._err(`Error: ${e.message}`);
        }
        this._endRun();
    }

    async _doFix(targetPath, key) {
        this._startRun();
        const ai     = new GoogleGenAI({ apiKey: key });
        const isFile = fs.existsSync(targetPath) && fs.statSync(targetPath).isFile();
        const fixed  = [];
        this._sys(`Fixing ${path.basename(targetPath)}...`);
        const history = [{
            role: 'user',
            parts: [{ text: `${isFile
                ? 'Fix ALL issues in this file. Read it, fix every problem, write the complete fixed file.'
                : 'Fix ALL issues in EVERY file in this folder. For EACH file: read it, fix problems, write complete fixed file. Do NOT skip any file. Process every single file.'
            }\nPath: ${targetPath}\n\nCRITICAL: Call write_file for EVERY file that has issues. Do not stop after fixing just one file.` }]
        }];
        try {
            await this._loop(ai, history, this._instrFix(), [
                this._toolList(), this._toolRead(), this._toolWrite(fixed)
            ]);
            if (fixed.length > 0 && !this.isStopped) {
                this._sys(`Opening diff for ${fixed.length} file(s)...`);
                for (const f of fixed) await showDiff(f.filePath, f.originalContent, f.newContent);
            }
        } catch(e) {
            if (!this.isStopped) this._err(`Error: ${e.message}`);
        }
        this._endRun();
    }

    async _doDelete(targetPath, displayName, isDir) {
        try {
            if (isDir) fs.rmSync(targetPath, { recursive: true, force: true });
            else fs.unlinkSync(targetPath);
            this._addMsg('assistant', `Deleted: ${displayName}`);
            vscode.window.showInformationMessage(`SyntraX: Deleted ${displayName}`);
        } catch(e) {
            this._err(`Delete failed: ${e.message}`);
        }
    }

    async _doChat(text, key) {
        const ai = new GoogleGenAI({ apiKey: key });
        this.postToWebview({ command: 'thinking', val: true });
        const history = this.messages
            .filter(m => m.role === 'user' || m.role === 'assistant')
            .slice(-20)
            .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] }));
        history.push({ role: 'user', parts: [{ text }] });
        try {
            const res = await this._retry(ai, {
                model: 'gemini-2.5-flash',
                contents: history,
                config: {
                    systemInstruction: `You are SyntraX, an expert AI coding assistant by Shubham Patel inside VS Code.
Help with code questions, debugging, explanations, best practices.
Be concise and practical. Use markdown with code blocks.`
                }
            });
            this.postToWebview({ command: 'thinking', val: false });
            this._addMsg('assistant', res.text);
        } catch(e) {
            this.postToWebview({ command: 'thinking', val: false });
            this._err(`Error: ${e.message}`);
        }
    }

    async _loop(ai, history, instruction, tools) {
        let maxIter = 30;
        while (!this.isStopped && maxIter-- > 0) {
            const res = await this._retry(ai, {
                model: 'gemini-2.5-flash',
                contents: history,
                config: {
                    systemInstruction: instruction,
                    tools: [{ functionDeclarations: tools.map(t => ({
                        name: t.name, description: t.description, parameters: t.parameters
                    }))}]
                }
            });
            if (this.isStopped) break;

            if (res.functionCalls?.length > 0) {
                history.push({
                    role: 'model',
                    parts: res.functionCalls.map(fc => ({ functionCall: fc }))
                });
                const results = [];
                for (const fc of res.functionCalls) {
                    if (this.isStopped) break;
                    const tool = tools.find(t => t.name === fc.name);
                    if (!tool) continue;
                    const labels = {
                        list_files:    `Scanning ${path.basename(fc.args?.directory || '')}`,
                        read_file:     `Reading ${path.basename(fc.args?.file_path || '')}`,
                        write_file:    `Fixed ${path.basename(fc.args?.file_path || '')}`,
                        create_folder: `Created folder ${path.basename(fc.args?.folder_path || '')}`,
                        create_file:   `Created ${path.basename(fc.args?.file_path || '')}`
                    };
                    if (labels[fc.name]) this._sys(labels[fc.name]);
                    const result = tool.execute(fc.args);
                    results.push({ name: fc.name, result });
                }
                history.push({
                    role: 'user',
                    parts: results.map(r => ({
                        functionResponse: { name: r.name, response: { result: r.result } }
                    }))
                });
            } else {
                this._addMsg('assistant', res.text);
                break;
            }
        }
    }

    _toolList() {
        return {
            name: 'list_files',
            description: 'List all code files in a directory recursively',
            parameters: {
                type: Type.OBJECT,
                properties: { directory: { type: Type.STRING } },
                required: ['directory']
            },
            execute({ directory }) {
                const files = [];
                const exts = ['.js','.jsx','.ts','.tsx','.html','.css','.py','.java','.cpp','.c','.json'];
                function scan(dir) {
                    try {
                        for (const item of fs.readdirSync(dir)) {
                            const full = path.join(dir, item);
                            if (['node_modules','dist','build','.git'].some(x => full.includes(x))) continue;
                            const stat = fs.statSync(full);
                            if (stat.isDirectory()) scan(full);
                            else if (exts.includes(path.extname(item))) files.push(full);
                        }
                    } catch(e) {}
                }
                scan(directory);
                return { files, count: files.length };
            }
        };
    }

    _toolRead() {
        return {
            name: 'read_file',
            description: 'Read the full content of a file',
            parameters: {
                type: Type.OBJECT,
                properties: { file_path: { type: Type.STRING } },
                required: ['file_path']
            },
            execute({ file_path }) {
                try { return { content: fs.readFileSync(file_path, 'utf-8') }; }
                catch(e) { return { error: e.message }; }
            }
        };
    }

    _toolWrite(fixedArr) {
        return {
            name: 'write_file',
            description: 'Write the complete fixed content to a file. Must write the ENTIRE file, not partial.',
            parameters: {
                type: Type.OBJECT,
                properties: {
                    file_path: { type: Type.STRING },
                    content:   { type: Type.STRING }
                },
                required: ['file_path', 'content']
            },
            execute({ file_path, content }) {
                try {
                    if (fixedArr && fs.existsSync(file_path)) {
                        const originalContent = fs.readFileSync(file_path, 'utf-8');
                        fixedArr.push({ filePath: file_path, originalContent, newContent: content });
                    }
                    fs.mkdirSync(path.dirname(file_path), { recursive: true });
                    fs.writeFileSync(file_path, content, 'utf-8');
                    return { success: true, file: path.basename(file_path) };
                } catch(e) { return { error: e.message }; }
            }
        };
    }

    _toolWriteCreate() {
        return {
            name: 'write_file',
            description: 'Write content to a new file',
            parameters: {
                type: Type.OBJECT,
                properties: {
                    file_path: { type: Type.STRING },
                    content:   { type: Type.STRING }
                },
                required: ['file_path', 'content']
            },
            execute({ file_path, content }) {
                try {
                    fs.mkdirSync(path.dirname(file_path), { recursive: true });
                    fs.writeFileSync(file_path, content, 'utf-8');
                    return { success: true };
                } catch(e) { return { error: e.message }; }
            }
        };
    }

    _toolMkdir() {
        return {
            name: 'create_folder',
            description: 'Create a folder',
            parameters: {
                type: Type.OBJECT,
                properties: { folder_path: { type: Type.STRING } },
                required: ['folder_path']
            },
            execute({ folder_path }) {
                try {
                    fs.mkdirSync(folder_path, { recursive: true });
                    return { success: true };
                } catch(e) { return { error: e.message }; }
            }
        };
    }

    _instrCreate() {
        return `You are SyntraX, an AI coding assistant by Shubham Patel.
Generate complete production-ready projects.

STEPS:
1. create_folder for project directory
2. write_file for EACH file with 100% COMPLETE working code

RULES:
- Use EXACT directory path provided
- Write COMPLETE, beautiful, working code - zero placeholders
- Modern CSS, fully functional JS
- Minimum: index.html + style.css + script.js
- NO TODOs, NO placeholders

After done, respond with a summary of files created.`;
    }

    _instrScan() {
        return `You are SyntraX, an AI coding assistant.
SCAN ONLY - DO NOT fix or write files.

STEPS:
1. list_files to get all files
2. read_file for EACH file, note exact line numbers
3. Report ALL issues

REPORT FORMAT (follow EXACTLY):
SCAN REPORT
Files scanned: X
Security: X
Bugs: X
Quality: X
HTML/CSS: X

Then for every issue on its own line:
- filename.ext:lineNumber -- short description

RULES:
- Include line numbers always
- One issue per line
- Do NOT write_file or fix anything

EXAMPLE:
SCAN REPORT
Files scanned: 2
Security: 1
Bugs: 2
Quality: 1
HTML/CSS: 1

- index.html:1 -- missing DOCTYPE declaration
- index.html:14 -- img tag missing alt attribute
- script.js:23 -- innerHTML XSS vulnerability
- script.js:47 -- console.log in production
- style.css:12 -- magic number instead of variable`;
    }

    _instrFix() {
        return `You are SyntraX, an AI coding assistant.
Fix ALL issues in ALL files. Do not skip any file.

STEPS:
1. list_files to get ALL files
2. read_file for EACH and EVERY file
3. write_file with COMPLETE fixed content for EACH file that has issues
4. After fixing one file, IMMEDIATELY continue to the next file
5. Only stop when ALL files have been processed

CRITICAL RULES:
- Process EVERY file from list_files - not just the first one
- write_file must contain the ENTIRE file content
- Fix ALL issues in one write_file call per file
- Do NOT stop early - fix every single file

WHAT TO FIX:
HTML - DOCTYPE, charset, viewport, alt attrs, semantic tags
CSS  - syntax errors, duplicate rules, missing properties
JS   - null checks, === instead of ==, innerHTML->textContent, remove console.log, var->const/let

FINAL REPORT FORMAT:
FIX COMPLETE
Scanned: X files | Fixed: Y files
Security: X fixed
Bugs: X fixed
Quality: X fixed
HTML/CSS: X fixed

Then list every fix:
- filename.ext:lineNumber -- what was fixed`;
    }

    _startRun() {
        this.isStopped = false;
        this.isRunning = true;
        this.postToWebview({ command: 'running', val: true });
    }

    _endRun() {
        this.isRunning = false;
        this.postToWebview({ command: 'running', val: false });
    }

    _addMsg(role, text) {
        this.messages.push({ role, text });
        const trimmed = this.messages.slice(-100);
        this.messages = trimmed;
        this.context.globalState.update('syntrax_messages', trimmed);
        this.postToWebview({ command: 'msg', role, text });
    }

    _sys(text) { this._addMsg('system', text); }
    _err(text) { this._addMsg('error',  text); }

    postToWebview(data) {
        try { this._view?.webview.postMessage(data); } catch(e) {}
    }

    async _retry(ai, payload, tries = 3, delay = 2000) {
        for (let i = 0; i < tries; i++) {
            try { return await ai.models.generateContent(payload); }
            catch(e) {
                if (e.status === 503 && i < tries - 1) {
                    await new Promise(r => setTimeout(r, delay));
                    delay *= 2;
                } else throw e;
            }
        }
    }

    _getHTML(webview) {
        const js  = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'main.js'));
        const css = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'style.css'));
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<link rel="stylesheet" href="${css}">
</head>
<body>

<div id="setup">
  <div class="setup-wrap">
    <div class="setup-eye">
      <svg width="80" height="56" viewBox="0 0 56 40" fill="none">
        <polyline points="10,12 3,20 10,28" stroke="#4fc3f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="28" cy="20" rx="13" ry="8" stroke="#4fc3f7" stroke-width="1.5"/>
        <circle cx="28" cy="20" r="4.5" fill="#141414" stroke="#4fc3f7" stroke-width="1.3"/>
        <circle cx="28" cy="20" r="2.2" fill="#4fc3f7"/>
        <circle cx="26.2" cy="18.8" r="0.9" fill="white" opacity="0.5"/>
        <polyline points="46,12 53,20 46,28" stroke="#4fc3f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>
    <div class="setup-name">SyntraX</div>
    <div class="setup-tagline">AI Coding Assistance</div>
    <input id="key-input" type="password" placeholder="Enter your Gemini API Key..." class="key-input" onkeydown="if(event.key==='Enter')saveKey()"/>
    <button class="btn-activate" onclick="saveKey()">Activate</button>
    <a href="https://aistudio.google.com/app/apikey" class="key-link">Get free API key</a>
    <div class="setup-by">by Shubham Patel</div>
  </div>
</div>

<div id="main" style="display:none">
  <div class="topbar">
    <div class="topbar-left">
      <svg width="50" height="35" viewBox="0 0 56 40" fill="none">
        <polyline points="10,12 3,20 10,28" stroke="#4fc3f7" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="28" cy="20" rx="13" ry="8" stroke="#4fc3f7" stroke-width="1.8"/>
        <circle cx="28" cy="20" r="4.5" fill="#141414" stroke="#4fc3f7" stroke-width="1.5"/>
        <circle cx="28" cy="20" r="2.2" fill="#4fc3f7"/>
        <polyline points="46,12 53,20 46,28" stroke="#4fc3f7" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span class="topbar-name">SyntraX</span>
    </div>
    <div class="topbar-right">
      <button class="tbtn" title="Clear chat" onclick="clearChat()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
        </svg>
      </button>
      <button class="tbtn" title="Change API key" onclick="showSetup()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3"/><path d="M19.07 4.93A10 10 0 0 0 4.93 19.07M19.07 4.93l-2.12 2.12M4.93 19.07l2.12-2.12"/>
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>
        </svg>
      </button>
    </div>
  </div>

  <div class="msgs" id="msgs">
    <div class="welcome" id="welcome">
      <svg class="w-eye" width="64" height="40" viewBox="0 0 56 40" fill="none">
        <polyline points="10,12 3,20 10,28" stroke="#4fc3f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="28" cy="20" rx="13" ry="8" stroke="#4fc3f7" stroke-width="1.5"/>
        <circle cx="28" cy="20" r="4.5" fill="#141414" stroke="#4fc3f7" stroke-width="1.3"/>
        <circle cx="28" cy="20" r="2.2" fill="#4fc3f7"/>
        <circle cx="26.2" cy="18.8" r="0.9" fill="white" opacity="0.5"/>
        <polyline points="46,12 53,20 46,28" stroke="#4fc3f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <div class="w-title">SyntraX</div>
      <div class="w-by">by Shubham Patel</div>
      <div class="w-cmds">
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">create calculator website inside tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">scan tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">fix index.html inside tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-hover">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-code">delete tester folder</span></div>
        </div>
        <div class="w-cmd w-cmd-plain">
          <div class="w-cmd-stripe"></div>
          <div class="w-cmd-body"><span class="w-cmd-text">or just ask anything...</span></div>
        </div>
      </div>
    </div>
  </div>

  <div class="thinking-row" id="thinking" style="display:none">
    <div class="t-dots"><span></span><span></span><span></span></div>
    <span class="t-label">SyntraX is thinking...</span>
  </div>

  <div class="input-wrap">
    <div class="input-box" id="input-box">
      <textarea id="inp" rows="1"
        placeholder="create, scan, fix, or ask anything..."
        onkeydown="onKey(event)"
        oninput="resize(this)"></textarea>
      <button class="send-btn" id="send-btn" onclick="send()">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 21l21-9L2 3v7l15 2-15 2v7z"/></svg>
      </button>
      <button class="stop-btn" id="stop-btn" onclick="stop()" style="display:none" title="Stop">
        <svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
      </button>
    </div>
    <div class="input-hint">Enter to send · Shift+Enter new line</div>
  </div>
</div>

<script src="${js}"></script>
</body>
</html>`;
    }
}

module.exports = ChatViewProvider;

